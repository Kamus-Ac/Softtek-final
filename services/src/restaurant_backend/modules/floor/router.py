from fastapi import APIRouter, Request

from restaurant_backend.api.dependencies import DB, CurrentUser, commit
from restaurant_backend.modules.floor import service
from restaurant_backend.modules.floor.schemas import (
    ControlInput,
    FloorStateResponse,
    GuestInput,
    LayoutInput,
    LayoutResponse,
    MealInput,
    PlacesInput,
)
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


@router.get("/floor-state", response_model=FloorStateResponse)
def get_state(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid)
    return service.state(db, rid)


@router.patch("/floor-visits/{visit_id}")
async def update_guests(
    rid: str, visit_id: str, data: GuestInput, request: Request, db: DB, user: CurrentUser
):
    auth.authorize(user, rid, auth.SERVICE)
    result = service.update_guests(db, rid, visit_id, data, user)
    await commit(request, db, rid, "floor-visits")
    return result


@router.patch("/floor-tables/{tid}/control")
async def update_control(rid: str, tid: str, data: ControlInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.SERVICE)
    result = service.update_control(db, rid, tid, data, user)
    await commit(request, db, rid, "floor-control")
    return result


@router.patch("/floor-visits/{visit_id}/meal")
async def update_meal(rid: str, visit_id: str, data: MealInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.SERVICE)
    result = service.update_meal(db, rid, visit_id, data, user)
    await commit(request, db, rid, "floor-meal")
    return result


@router.put("/floor-visits/{visit_id}/places")
async def update_places(
    rid: str, visit_id: str, data: PlacesInput, request: Request, db: DB, user: CurrentUser
):
    auth.authorize(user, rid, auth.SERVICE)
    result = service.update_places(db, rid, visit_id, data, user)
    await commit(request, db, rid, "floor-places")
    return result
