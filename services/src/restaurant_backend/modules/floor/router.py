from fastapi import APIRouter, Request

from restaurant_backend.api.dependencies import DB, CurrentUser, commit
from restaurant_backend.modules.floor import service
from restaurant_backend.modules.floor.schemas import LayoutInput, LayoutResponse
from restaurant_backend.services import auth

router = APIRouter(prefix="/api/restaurants/{rid}", tags=["floor"])


@router.get("/floor-layout", response_model=LayoutResponse)
def get_layout(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid)
    return service.layout(db, rid)


@router.put("/floor-layout", response_model=LayoutResponse)
async def save_layout(rid: str, data: LayoutInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    result = service.save_layout(db, rid, data, user)
    await commit(request, db, rid, "floor-layout")
    return result
