import base64
import json
import re

from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, Response
from sqlalchemy import select

from restaurant_backend.api.dependencies import DB, CurrentUser, commit
from restaurant_backend.core.errors import require
from restaurant_backend.core.security import timestamp, utcnow
from restaurant_backend.database.models import VisionDevice, VisionEvent, VisionSource, Zone
from restaurant_backend.schemas.inputs import (
    AnalysisInput,
    EventInput,
    ObservationInput,
    SourceInput,
    ZoneInput,
)
from restaurant_backend.services import (
    auth,
    catalog,
    vision,
    vision_device,
    vision_live,
    vision_recordings,
    vision_tables,
)
from restaurant_backend.services.serialization import serialize
from restaurant_backend.vision.rules import validate_polygon

router = APIRouter(prefix="/api/restaurants/{rid}", tags=["vision"])


@router.get("/vision-events")
def events(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid)
    return vision.events(db, rid)


@router.post("/vision-events")
async def ingest(rid: str, data: EventInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    result = vision.ingest(db, rid, data)
    await commit(request, db, rid, "vision-events")
    return result


@router.post("/vision-events/{eid}/ack")
async def acknowledge(rid: str, eid: str, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.SERVICE)
    row = db.scalar(select(VisionEvent).where(VisionEvent.restaurant_id == rid, VisionEvent.id == eid))
    require(row is not None, "Alerta no encontrada", 404)
    row.acknowledged_at = utcnow()
    await commit(request, db, rid, "vision-events")
    return {"ok": True}


@router.post("/vision/observe")
async def observe(rid: str, data: ObservationInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    result = vision.observe(db, rid, data)
    await commit(request, db, rid, "vision")
    return result


@router.get("/zones")
def zones(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    return [
        {"id": z.id, "tableId": z.table_id, "points": json.loads(z.points_json)}
        for z in db.scalars(select(Zone).where(Zone.restaurant_id == rid))
    ]


@router.post("/zones")
async def save_zone(rid: str, data: ZoneInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    catalog.restaurant(db, rid, lock=True)
    catalog.table(db, rid, data.table_id)
    validate_polygon(data.points)
    row = db.scalar(select(Zone).where(Zone.restaurant_id == rid, Zone.table_id == data.table_id))
    if not row:
        row = Zone(restaurant_id=rid, table_id=data.table_id)
        db.add(row)
    row.points_json = json.dumps(data.points)
    await commit(request, db, rid, "zones")
    return {"ok": True}


@router.delete("/zones/{zid}")
async def delete_zone(rid: str, zid: str, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    row = db.scalar(select(Zone).where(Zone.restaurant_id == rid, Zone.id == zid))
    require(row is not None, "Zona no encontrada", 404)
    db.delete(row)
    await commit(request, db, rid, "zones")
    return {"ok": True}


@router.get("/vision/source")
def source(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    row = db.get(VisionSource, rid)
    return (
        serialize(row, exclude=("restaurant_id", "reference_jpeg", "reference_at", "analysis_active"))
        if row
        else {"kind": "frames", "label": "simulacion.1", "url": ""}
    )


def _source_row(db, rid: str) -> VisionSource:
    row = db.get(VisionSource, rid)
    if not row:
        row = VisionSource(restaurant_id=rid, kind="frames", label="simulacion.1", url="")
        db.add(row)
    return row


def _calibration(db, rid: str) -> dict:
    row = db.get(VisionSource, rid)
    zones = db.scalars(select(Zone).where(Zone.restaurant_id == rid)).all()
    has_reference = bool(row and row.reference_jpeg)
    return {
        "reference": {"capturedAt": timestamp(row.reference_at)}
        if has_reference and row.reference_at
        else None,
        "analysisActive": bool(row and row.analysis_active),
        "zones": len(zones),
    }


@router.get("/vision/calibration")
def calibration(rid: str, db: DB, user: CurrentUser):
    """Paso a paso de la cámara: foto de referencia, zonas y si el análisis está encendido."""
    auth.authorize(user, rid, auth.MANAGE)
    return _calibration(db, rid)


@router.post("/vision/calibration/reference")
async def take_reference(rid: str, request: Request, db: DB, user: CurrentUser):
    """Guarda el cuadro en vivo actual como foto de referencia para marcar las mesas."""
    auth.authorize(user, rid, auth.MANAGE)
    require(catalog.restaurant(db, rid, lock=True).active, "Restaurante inactivo", 403)
    frame = request.app.state.live_vision.latest(rid)
    device = db.get(VisionDevice, frame["cameraId"]) if frame else None
    require(
        frame is not None and device is not None and device.active and device.restaurant_id == rid,
        "No hay señal de la cámara; conéctala antes de tomar la foto",
        409,
    )
    row = _source_row(db, rid)
    row.reference_jpeg = base64.b64decode(frame["jpeg"])
    row.reference_at = utcnow()
    await commit(request, db, rid, "vision")
    return _calibration(db, rid)


@router.get("/vision/calibration/reference")
def reference_image(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    row = db.get(VisionSource, rid)
    require(row is not None and row.reference_jpeg is not None, "Aún no hay foto de referencia", 404)
    return Response(row.reference_jpeg, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@router.put("/vision/calibration/analysis")
async def set_analysis(rid: str, data: AnalysisInput, request: Request, db: DB, user: CurrentUser):
    """Enciende o pausa el análisis de mesas; la cámara lo lee de /vision/config."""
    auth.authorize(user, rid, auth.MANAGE)
    catalog.restaurant(db, rid, lock=True)
    if data.active:
        has_zones = db.scalar(select(Zone.id).where(Zone.restaurant_id == rid).limit(1)) is not None
        require(has_zones, "Marca al menos una zona de mesa antes de iniciar el análisis")
    row = _source_row(db, rid)
    row.analysis_active = data.active
    await commit(request, db, rid, "vision")
    return _calibration(db, rid)


@router.put("/vision/source")
async def save_source(rid: str, data: SourceInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    row = db.get(VisionSource, rid)
    if not row:
        row = VisionSource(restaurant_id=rid)
        db.add(row)
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    await commit(request, db, rid, "vision")
    return {"ok": True}


def frames(request):
    directory = request.app.state.settings.frames_directory
    return (
        sorted(p for p in directory.iterdir() if p.is_file() and re.fullmatch(r"\d{5}\.jpg", p.name))
        if directory.is_dir()
        else []
    )


@router.get("/vision/frames")
def list_frames(rid: str, request: Request, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    return [{"index": index, "name": path.name} for index, path in enumerate(frames(request))]


@router.get("/vision/frames/{index}")
def frame(rid: str, index: int, request: Request, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    files = frames(request)
    require(0 <= index < len(files), "Fotograma no encontrado", 404)
    return FileResponse(files[index], media_type="image/jpeg")


@router.get("/vision/devices")
def list_devices(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    return vision_device.list_devices(db, rid)


@router.post("/vision/devices", status_code=201)
async def register_device(rid: str, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    try:
        payload = await request.json()
    except ValueError:
        require(False, "Cuerpo JSON inválido")
    result = vision_device.register_device(db, rid, payload)
    await commit(request, db, rid, "vision")
    return result


@router.delete("/vision/devices/{did}")
async def revoke_device(rid: str, did: str, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    result = vision_device.revoke_device(db, rid, did)
    await commit(request, db, rid, "vision")
    request.app.state.live_vision.revoke(rid, did)
    request.app.state.table_states.revoke(rid, did)
    return result


@router.get("/vision/live")
def live_frame(rid: str, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    require(catalog.restaurant(db, rid).active, "Restaurante inactivo", 403)
    frame = request.app.state.live_vision.latest(rid)
    if frame:
        device = db.get(VisionDevice, frame["cameraId"])
        if device and device.active and device.restaurant_id == rid:
            return {"status": "live", "frame": frame}
    return {"status": "offline"}


@router.post("/vision/live")
async def publish_live_frame(rid: str, request: Request):
    authorization = request.headers.get("authorization", "")
    sessions = request.app.state.database.sessions

    def authenticate():
        with sessions() as db:
            return vision_device.authenticate_device(db, rid, authorization).id

    await run_in_threadpool(authenticate)
    body = bytearray()
    async for chunk in request.stream():
        require(len(body) + len(chunk) <= vision_live.MAX_BODY_BYTES, "Cuadro demasiado grande", 413)
        body.extend(chunk)
    try:
        payload = json.loads(body)
    except (ValueError, RecursionError):
        require(False, "Cuerpo JSON inválido")

    def publish():
        frame, captured_at = vision_live.validate_frame(payload)
        camera_id = authenticate()
        request.app.state.live_vision.publish(rid, camera_id, frame, captured_at)

    await run_in_threadpool(publish)
    return {"ok": True}


@router.get("/vision/config")
def device_config(rid: str, request: Request, db: DB):
    vision_device.authenticate_device(db, rid, request.headers.get("authorization", ""))
    return vision_device.device_config(db, rid)


@router.post("/vision/ingest")
async def device_ingest(rid: str, request: Request, db: DB):
    device = vision_device.authenticate_device(db, rid, request.headers.get("authorization", ""))
    try:
        payload = await request.json()
    except ValueError:
        require(False, "Cuerpo JSON inválido")
    result = vision_device.ingest_tracked_event(db, rid, device, payload)
    if not result["duplicate"]:
        await commit(request, db, rid, "vision-events")
        if result["applied"]:
            await request.app.state.hub.broadcast(rid, "tables")
    return result


@router.get("/vision/tables-state")
def tables_state(rid: str, request: Request, db: DB, user: CurrentUser):
    """Conteo de mesas y ocupación según la cámara; lo ven meseros, cocina y gerencia."""
    auth.authorize(user, rid, auth.STAFF)
    require(catalog.restaurant(db, rid).active, "Restaurante inactivo", 403)
    item = request.app.state.table_states.latest(rid)
    if item:
        device = db.get(VisionDevice, item[0])
        if device and device.active and device.restaurant_id == rid:
            return {"status": "ready", "state": {**item[1], "cameraId": item[0]}}
    return {"status": "offline"}


@router.post("/vision/tables-state")
async def publish_tables_state(rid: str, request: Request):
    authorization = request.headers.get("authorization", "")
    sessions = request.app.state.database.sessions

    def active_tables():
        with sessions() as db:
            device = vision_device.authenticate_device(db, rid, authorization)
            config = vision_device.device_config(db, rid)
            return device.id, {t["id"] for t in config["tables"]}

    await run_in_threadpool(active_tables)
    body = bytearray()
    async for chunk in request.stream():
        require(len(body) + len(chunk) <= vision_live.MAX_BODY_BYTES, "Estado demasiado grande", 413)
        body.extend(chunk)
    try:
        payload = json.loads(body)
    except (ValueError, RecursionError):
        require(False, "Cuerpo JSON inválido")

    def publish():
        camera_id, table_ids = active_tables()
        state, captured_at = vision_tables.validate_state(payload, table_ids)
        request.app.state.table_states.publish(rid, camera_id, state, captured_at)

    await run_in_threadpool(publish)
    await request.app.state.hub.broadcast(rid, "tables-state")
    return {"ok": True}


# El límite general de la API es 2 MB; un bloque de 60 s pesa varios MB.
@router.post("/vision/recordings", status_code=201, max_body_size=vision_recordings.MAX_SEGMENT_BYTES)
async def upload_recording(rid: str, request: Request, startedAt: str, endedAt: str, frames: str):
    """Bloque MP4 de la cámara (cuerpo video/mp4 crudo, máx. 50 MB) con token del dispositivo."""
    authorization = request.headers.get("authorization", "")
    sessions = request.app.state.database.sessions
    settings = request.app.state.settings

    def authenticate():
        with sessions() as db:
            return vision_device.authenticate_device(db, rid, authorization).id

    camera_id = await run_in_threadpool(authenticate)
    body = bytearray()
    async for chunk in request.stream():
        require(
            len(body) + len(chunk) <= vision_recordings.MAX_SEGMENT_BYTES, "Grabación demasiado grande", 413
        )
        body.extend(chunk)

    def store():
        meta = vision_recordings.save(
            settings.recordings_directory, rid, camera_id, bytes(body), startedAt, endedAt, frames
        )
        vision_recordings.purge(
            settings.recordings_directory,
            rid,
            settings.recordings_retention_hours,
            int(settings.recordings_max_gb * 1024**3),
        )
        return meta

    return await run_in_threadpool(store)


@router.get("/vision/recordings")
def list_recordings(
    rid: str, request: Request, user: CurrentUser, since: str | None = None, until: str | None = None
):
    """Solo gerencia: las grabaciones son datos personales de clientes y personal."""
    auth.authorize(user, rid, auth.MANAGE)
    settings = request.app.state.settings
    return {
        **vision_recordings.listing(settings.recordings_directory, rid, since, until),
        "retentionHours": settings.recordings_retention_hours,
    }


@router.get("/vision/recordings/{recording_id}")
def get_recording(rid: str, recording_id: str, request: Request, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    path = vision_recordings.path_for(request.app.state.settings.recordings_directory, rid, recording_id)
    return FileResponse(
        path,
        media_type="video/mp4",
        filename=f"camara-{recording_id}.mp4",
        headers={"Cache-Control": "private, no-store"},
    )
