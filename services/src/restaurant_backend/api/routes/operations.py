import re
from datetime import date as Date
from datetime import time as Time

from fastapi import APIRouter, Request
from sqlalchemy import select

from restaurant_backend.api.dependencies import DB, CurrentUser, commit
from restaurant_backend.database.models import MailOutbox
from restaurant_backend.modules.booking.schemas import (
    AvailableTable,
    ReservationSchedule,
    ReservationTransition,
)
from restaurant_backend.modules.ordering.schemas import OrderTransition
from restaurant_backend.schemas.inputs import Booking, OrderInput, Slot
from restaurant_backend.services import auth, cash_close, orders, reports, reservations, service_report
from restaurant_backend.services.serialization import serialize

router = APIRouter(prefix="/api/restaurants/{rid}", tags=["operations"])


@router.get("/orders")
def list_orders(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid)
    return orders.orders(db, rid)


@router.post("/orders", status_code=201)
async def create_order(rid: str, data: OrderInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.SERVICE)
    result = orders.create_order(db, rid, data, user)
    await commit(request, db, rid, "orders")
    return result


@router.patch("/orders/{oid}")
async def change_order(
    rid: str, oid: str, data: OrderTransition, request: Request, db: DB, user: CurrentUser
):
    auth.authorize(user, rid)
    result = orders.transition(db, rid, oid, data.status, user, data.expected_revision, data.reason)
    await commit(request, db, rid, "orders")
    return result


@router.post("/tables/{tid}/{action}")
async def table_action(rid: str, tid: str, action: str, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.SERVICE)
    result = orders.table_action(db, rid, tid, action, user)
    await commit(request, db, rid, "tables")
    return result


@router.get("/reservation-availability", response_model=list[AvailableTable])
def reservation_availability(
    rid: str, date: Date, time: Time, guests: int, db: DB, user: CurrentUser, reservationId: str | None = None
):
    auth.authorize(user, rid, auth.SERVICE)
    data = Slot(date=date, time=time, guests=guests)
    if reservationId:
        reservations.confirmed(db, rid, reservationId)
    return [
        {"id": row.id, "label": row.label, "seats": row.seats}
        for row in reservations.available(db, rid, data, reservationId)
    ]


@router.get("/reservations")
def list_reservations(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.SERVICE)
    return reservations.list_reservations(db, rid)


@router.post("/reservations", status_code=201)
async def create_reservation(rid: str, data: Booking, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.SERVICE)
    result = reservations.reserve(db, rid, data, request.app.state.settings)
    await commit(request, db, rid, "reservations")
    return result


@router.patch("/reservations/{reservation_id}")
async def change_reservation(
    rid: str, reservation_id: str, data: ReservationTransition, request: Request, db: DB, user: CurrentUser
):
    auth.authorize(user, rid, auth.SERVICE)
    result = reservations.transition(db, rid, reservation_id, data.status, data.expected_version, user.id)
    await commit(request, db, rid, "reservations")
    return result


@router.put("/reservations/{reservation_id}/schedule")
async def reschedule_reservation(
    rid: str, reservation_id: str, data: ReservationSchedule, request: Request, db: DB, user: CurrentUser
):
    auth.authorize(user, rid, auth.SERVICE)
    result = reservations.reschedule(db, rid, reservation_id, data, request.app.state.settings)
    await commit(request, db, rid, "reservations")
    return result


@router.get("/reports")
def report(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    return reports.report(db, rid)


@router.get("/reports/cash-close")
def cash_close_report(rid: str, db: DB, user: CurrentUser, date: Date | None = None):
    auth.authorize(user, rid, auth.MANAGE)
    return cash_close.cash_close(db, rid, date)


@router.get("/reports/service")
def service_report_view(rid: str, db: DB, user: CurrentUser, date: Date | None = None):
    auth.authorize(user, rid, auth.MANAGE)
    return service_report.service_report(db, rid, date)


@router.get("/mail")
def mail(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    return [
        {
            **serialize(row, exclude=("restaurant_id", "body")),
            "body": re.sub(r"([?#]token=)[a-f0-9]{64}\b", r"\1[privado]", row.body),
        }
        for row in db.scalars(
            select(MailOutbox)
            .where(MailOutbox.restaurant_id == rid)
            .order_by(MailOutbox.created_at.desc())
            .limit(50)
        )
    ]
