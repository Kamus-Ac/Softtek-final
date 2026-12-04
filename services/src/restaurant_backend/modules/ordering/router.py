from fastapi import APIRouter, Request

from restaurant_backend.api.dependencies import DB, CurrentUser, commit
from restaurant_backend.modules.ordering import service
from restaurant_backend.modules.ordering.schemas import OptionsInput
from restaurant_backend.services import auth

router = APIRouter(prefix="/api/restaurants/{rid}", tags=["ordering"])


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
