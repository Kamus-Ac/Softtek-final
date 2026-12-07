from fastapi import APIRouter, Request

from restaurant_backend.api.dependencies import DB, CurrentUser, commit
from restaurant_backend.core.security import utcnow
from restaurant_backend.services import auth, catalog

from . import production, profiles
from .production_schemas import ClockResponse, ProductionAction, ProductionEvent
from .schemas import ProfileInput, ProfileResponse

router = APIRouter(prefix="/api/restaurants/{rid}", tags=["kitchen"])


@router.get("/kitchen/clock", response_model=ClockResponse)
def kitchen_clock(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.SERVICE | auth.KITCHEN)
    catalog.restaurant(db, rid)
    return {"serverNow": utcnow()}


@router.post("/orders/{oid}/production/{iid}")
async def production_action(
    rid: str, oid: str, iid: str, data: ProductionAction, request: Request, db: DB, user: CurrentUser
):
    auth.authorize(user, rid, auth.SERVICE | auth.KITCHEN)
    result = production.change(db, rid, oid, iid, data, user)
    await commit(request, db, rid, "orders")
    return result


@router.get("/orders/{oid}/production-history", response_model=list[ProductionEvent])
def production_history(rid: str, oid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.SERVICE | auth.KITCHEN)
    return production.events(db, rid, oid)


@router.get("/products/{pid}/kitchen-profile", response_model=ProfileResponse)
def get_profile(rid: str, pid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.SERVICE | auth.KITCHEN)
    return profiles.view(db, rid, pid)


@router.put("/products/{pid}/kitchen-profile", response_model=ProfileResponse)
async def put_profile(rid: str, pid: str, data: ProfileInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    result = profiles.save(db, rid, pid, data, user)
    await commit(request, db, rid, "products")
    return result
