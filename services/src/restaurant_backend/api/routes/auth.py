from fastapi import APIRouter, Request
from sqlalchemy import select

from restaurant_backend.api.dependencies import DB, CurrentUser
from restaurant_backend.core.security import digest
from restaurant_backend.database.models import AuthSession, Reservation
from restaurant_backend.schemas.inputs import Login, Register
from restaurant_backend.services import auth, catalog, reservations
from restaurant_backend.services.serialization import user_view

router = APIRouter(tags=["authentication"])


@router.post("/api/auth/login")
def login(data: Login, request: Request, db: DB):
    request.app.state.rate.check(request, "login")
    result = auth.login(db, data, request.app.state.settings.session_hours)
    db.commit()
    return result


@router.post("/api/auth/register")
def register(data: Register, request: Request, db: DB):
    request.app.state.rate.check(request, "register")
    auth.register(db, data)
    result = auth.login(db, data, request.app.state.settings.session_hours)
    db.commit()
    return result


@router.get("/api/auth/me")
def me(user: CurrentUser):
    return user_view(user)


@router.post("/api/auth/logout")
def logout(request: Request, db: DB, user: CurrentUser):
    entry = db.get(AuthSession, digest(request.headers.get("authorization", "").removeprefix("Bearer ")))
    if entry:
        db.delete(entry)
    db.commit()
    return {"ok": True}


@router.get("/api/customer/reservations")
def customer_reservations(request: Request, db: DB, user: CurrentUser):
    auth.require_role(user, {"customer"})
    rows = db.scalars(
        select(Reservation).where(Reservation.customer_id == user.id).order_by(Reservation.starts_at.desc())
    )
    return [
        {
            **reservations.reservation_view(db, row),
            "restaurant": catalog.profile_view(db, row.restaurant_id),
            "confirmationUrl": request.app.state.settings.public_origin
            + "/reserva/"
            + row.id
            + "?token="
            + row.secret,
        }
        for row in rows
    ]
