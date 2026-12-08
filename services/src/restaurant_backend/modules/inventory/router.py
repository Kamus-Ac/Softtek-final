from fastapi import APIRouter, Request
from pydantic import Field

from restaurant_backend.api.dependencies import DB, CurrentUser, commit
from restaurant_backend.schemas.inputs import Input
from restaurant_backend.services import auth, catalog

from . import service

router = APIRouter(prefix="/api/restaurants/{rid}", tags=["inventory"])


class StockInput(Input):
    tracked: bool = True
    quantity: int = Field(ge=0, le=1_000_000, strict=True)
    low_threshold: int = Field(default=5, ge=0, le=1_000_000, strict=True)


@router.get("/inventory")
def inventory(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.STAFF)
    catalog.restaurant(db, rid)
    return service.view(db, rid)


@router.put("/inventory/{pid}")
async def save_stock(rid: str, pid: str, data: StockInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    catalog.restaurant(db, rid, lock=True)
    result = service.save(db, rid, pid, data, user)
    await commit(request, db, rid, "products")
    return result
