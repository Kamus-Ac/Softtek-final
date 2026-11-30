from fastapi import APIRouter, Request
from sqlalchemy import select

from restaurant_backend.api.dependencies import DB, CurrentUser, commit
from restaurant_backend.core.security import timestamp
from restaurant_backend.database.models import PageVersion
from restaurant_backend.schemas.inputs import PageInput
from restaurant_backend.services import auth, pages

router = APIRouter(prefix="/api/restaurants/{rid}/page", tags=["pages"])


@router.get("")
def get_page(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    return pages.page_view(pages.get_page(db, rid))


@router.put("")
async def save(rid: str, data: PageInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    result = pages.save_page(db, rid, data)
    await commit(request, db, rid, "page")
    return result


@router.post("/publish")
async def publish(rid: str, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    result = pages.publish(db, rid, request.app.state.settings)
    await commit(request, db, rid, "page")
    return result


@router.get("/history")
def history(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    return [
        {"id": row.id, "publishedAt": timestamp(row.published_at)}
        for row in db.scalars(
            select(PageVersion)
            .where(PageVersion.restaurant_id == rid)
            .order_by(PageVersion.published_at.desc())
        )
    ]


@router.post("/history/{version_id}/restore")
async def restore(rid: str, version_id: str, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    result = pages.restore(db, rid, version_id)
    await commit(request, db, rid, "page")
    return result
