from fastapi import APIRouter, Request
from fastapi.responses import FileResponse
from starlette.concurrency import run_in_threadpool

from restaurant_backend.api.dependencies import DB, CurrentUser
from restaurant_backend.core.errors import require
from restaurant_backend.services import auth, catalog, media

router = APIRouter(tags=["media"])


@router.post("/api/restaurants/{rid}/images", status_code=201)
async def upload_image(rid: str, request: Request, db: DB, user: CurrentUser):
    """Foto de portada o de platillo: cuerpo crudo image/jpeg, image/png o image/webp.

    Devuelve ``{"url": "/media/<rid>/<archivo>"}`` para guardarla como ``imageUrl``
    en el perfil o en el producto (la foto no se asigna sola).
    """
    auth.authorize(user, rid, auth.MANAGE)
    catalog.restaurant(db, rid)
    body = bytearray()
    async for chunk in request.stream():
        require(len(body) + len(chunk) <= media.MAX_IMAGE_BYTES, "La foto debe pesar menos de 1.9 MB", 413)
        body.extend(chunk)
    url = await run_in_threadpool(media.save, request.app.state.settings.uploads_directory, rid, bytes(body))
    return {"url": url}


@router.get("/media/{rid}/{name}")
def image(rid: str, name: str, request: Request):
    """Pública: las fotos se muestran en Zomak-Go. El nombre es aleatorio e inmutable."""
    path, media_type = media.path_for(request.app.state.settings.uploads_directory, rid, name)
    return FileResponse(
        path, media_type=media_type, headers={"Cache-Control": "public, max-age=31536000, immutable"}
    )
