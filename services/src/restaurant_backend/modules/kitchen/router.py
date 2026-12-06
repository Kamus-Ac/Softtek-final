from fastapi import APIRouter, Request

from restaurant_backend.api.dependencies import DB, CurrentUser, commit
from restaurant_backend.services import auth

from . import profiles
from .schemas import ProfileInput, ProfileResponse

router = APIRouter(prefix="/api/restaurants/{rid}", tags=["kitchen"])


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
