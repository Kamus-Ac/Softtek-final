from typing import Annotated

from fastapi import APIRouter, Depends, Request

from restaurant_backend.core.errors import require
from restaurant_backend.modules.zomak_ai.contracts import DesignProposal, DesignRequest
from restaurant_backend.modules.zomak_ai.service import RestaurantContext
from restaurant_backend.services import auth, catalog

router = APIRouter(prefix="/api/restaurants/{rid}/page/ai", tags=["zomak-ai"])


def restaurant_context(rid: str, request: Request):
    # Read-only authorization. Close the session before the provider is called,
    # without taking the SQLite write lock used by ordinary modifying POSTs.
    with request.app.state.database.sessions() as db:
        user = auth.authenticate(db, request.headers.get("authorization", ""))
        require(user is not None, "Se requiere iniciar sesión", 401)
        auth.authorize(user, rid, auth.MANAGE)
        restaurant = catalog.restaurant(db, rid)
        return RestaurantContext(
            user_id=user.id,
            restaurant_id=restaurant.id,
            public_profile={
                "name": restaurant.name,
                "city": restaurant.city,
                "cuisine": restaurant.cuisine,
                "description": restaurant.description,
            },
        )


@router.post("/proposals", response_model=DesignProposal)
async def propose(
    data: DesignRequest,
    request: Request,
    context: Annotated[RestaurantContext, Depends(restaurant_context)],
):
    return await request.app.state.zomak_ai.propose(data, context)
