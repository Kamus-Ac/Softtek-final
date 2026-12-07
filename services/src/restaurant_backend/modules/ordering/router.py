from uuid import UUID

from fastapi import APIRouter, Request
from sqlalchemy import select

from restaurant_backend.api.dependencies import DB, CurrentUser, commit
from restaurant_backend.core.errors import require
from restaurant_backend.database.models import Order
from restaurant_backend.modules.ordering import history, service
from restaurant_backend.modules.ordering.models import OrderRequest, OrderState
from restaurant_backend.modules.ordering.schemas import HistoryResponse, OptionsInput, RequestReceiptResponse
from restaurant_backend.services import auth

router = APIRouter(prefix="/api/restaurants/{rid}", tags=["ordering"])


@router.get("/orders/{oid}/history", response_model=HistoryResponse)
def get_history(rid: str, oid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid)
    return history.events(db, rid, oid)


@router.get("/order-requests/{request_id}", response_model=RequestReceiptResponse)
def request_status(rid: str, request_id: UUID, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.SERVICE)
    receipt = db.get(OrderRequest, (rid, str(request_id)))
    require(receipt is not None and receipt.actor_id == user.id, "Envío no encontrado", 404)
    order = db.scalar(select(Order).where(Order.id == receipt.order_id, Order.restaurant_id == rid))
    require(order is not None, "Pedido no encontrado", 404)
    state = db.get(OrderState, order.id)
    return {"orderId": order.id, "status": order.status, "revision": state.revision if state else 0}


@router.get("/ordering-menu")
def menu(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.SERVICE)
    return service.menu(db, rid)


@router.get("/products/{pid}/options")
def get_options(rid: str, pid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    return service.options_view(db, rid, pid)


@router.put("/products/{pid}/options")
async def save_options(rid: str, pid: str, data: OptionsInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    result = service.save_options(db, rid, pid, data, user)
    await commit(request, db, rid, "products")
    return result
