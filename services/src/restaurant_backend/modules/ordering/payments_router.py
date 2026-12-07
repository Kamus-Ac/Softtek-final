from uuid import UUID

from fastapi import APIRouter, Request

from restaurant_backend.api.dependencies import DB, CurrentUser, commit
from restaurant_backend.modules.ordering import payments
from restaurant_backend.modules.ordering.payments_schemas import PaymentInput, RefundInput
from restaurant_backend.services import auth

router = APIRouter(prefix="/api/restaurants/{rid}", tags=["demo-payments"])


@router.post("/floor-visits/{vid}/accounts/{aid}/payments", status_code=201)
async def pay(rid: str, vid: str, aid: str, data: PaymentInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.SERVICE)
    result = payments.pay(db, rid, vid, aid, data, user)
    await commit(request, db, rid, "orders")
    return result


@router.post("/floor-visits/{vid}/payments/{pid}/refund", status_code=201)
async def refund(
    rid: str, vid: str, pid: str, data: RefundInput, request: Request, db: DB, user: CurrentUser
):
    auth.authorize(user, rid, auth.MANAGE)
    result = payments.refund(db, rid, vid, pid, data, user)
    await commit(request, db, rid, "orders")
    return result


@router.get("/account-requests/{request_id}")
def receipt(rid: str, request_id: UUID, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.SERVICE)
    return payments.receipt(db, rid, user, request_id)
