"""Dispositivos de visión, configuración restringida e ingesta estricta de eventos."""

import json
import math
import re
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from restaurant_backend.core.errors import require
from restaurant_backend.core.security import aware, digest, timestamp, token, utcnow
from restaurant_backend.database.models import (
    Table,
    TableVisit,
    VisionDevice,
    VisionEvent,
    VisionReceipt,
    VisionSource,
    VisionTracking,
    Zone,
)
from restaurant_backend.modules.floor.models import TableControl
from restaurant_backend.services import catalog

UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.IGNORECASE)
TIMESTAMP_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$")
BEARER_RE = re.compile(r"^Bearer ([a-f0-9]{64})$")
VIDEO_SOURCE = "sam2-annotated-video"
# Productor en vivo (live.py + ocupacion.py): puede abrir mesas y nunca bloquea su cola
# con un rechazo permanente; los conflictos se responden con applied=false y un motivo.
LIVE_SOURCE = "sam2-live"
SOURCES = (VIDEO_SOURCE, LIVE_SOURCE)


def _device_view(row: VisionDevice) -> dict:
    return {
        "id": row.id,
        "restaurantId": row.restaurant_id,
        "name": row.name,
        "active": bool(row.active),
        "createdAt": timestamp(row.created_at),
    }


def list_devices(db: Session, rid: str) -> list[dict]:
    rows = db.scalars(
        select(VisionDevice)
        .where(VisionDevice.restaurant_id == rid)
        .order_by(VisionDevice.created_at, VisionDevice.id)
    )
    return [_device_view(row) for row in rows]


def register_device(db: Session, rid: str, data: object) -> dict:
    require(isinstance(data, dict) and set(data.keys()) == {"name"}, "Registro de dispositivo inválido")
    raw_name = data.get("name")
    require(isinstance(raw_name, str), "Nombre inválido")
    name = raw_name.strip()
    require(1 <= len(name) <= 100, "Nombre debe tener entre 1 y 100 caracteres")
    catalog.restaurant(db, rid, lock=True)
    raw_token = token()
    row = VisionDevice(
        restaurant_id=rid,
        name=name,
        token_hash=digest(raw_token),
        active=True,
        created_at=utcnow(),
    )
    db.add(row)
    db.flush()
    return {**_device_view(row), "token": raw_token}


def revoke_device(db: Session, rid: str, device_id: str) -> dict:
    row = db.scalar(
        select(VisionDevice).where(VisionDevice.restaurant_id == rid, VisionDevice.id == device_id)
    )
    require(row is not None, "Dispositivo no encontrado", 404)
    row.active = False
    db.flush()
    return {"ok": True}


def authenticate_device(db: Session, rid: str, authorization: str) -> VisionDevice:
    match = BEARER_RE.match(authorization or "")
    require(match is not None, "Credencial de dispositivo inválida", 401)
    device = db.scalar(
        select(VisionDevice).where(
            VisionDevice.token_hash == digest(match.group(1)),
            VisionDevice.active.is_(True),
        )
    )
    require(device is not None, "Credencial de dispositivo inválida", 401)
    require(device.restaurant_id == rid, "Dispositivo fuera de su restaurante", 403)
    rest = catalog.restaurant(db, rid)
    require(rest.active, "Restaurante inactivo", 403)
    return device


def device_config(db: Session, rid: str) -> dict:
    rest = catalog.restaurant(db, rid)
    active_tables = list(
        db.scalars(
            select(Table)
            .where(Table.restaurant_id == rid, Table.active.is_(True))
            .order_by(Table.label, Table.id)
        )
    )
    active_ids = {t.id for t in active_tables}
    source = db.get(VisionSource, rid)
    zones = [
        {"tableId": z.table_id, "points": json.loads(z.points_json)}
        for z in db.scalars(select(Zone).where(Zone.restaurant_id == rid))
        if z.table_id in active_ids
    ]
    return {
        "restaurantId": rid,
        "thresholdSeconds": rest.threshold_seconds,
        "tables": [{"id": t.id, "label": t.label, "status": t.status} for t in active_tables],
        "zones": zones,
        "analysisActive": bool(source and source.analysis_active),
    }


def _exact_object(value: object, allowed: set[str], required: set[str] | None = None) -> dict:
    req = allowed if required is None else required
    require(
        isinstance(value, dict) and set(value.keys()) <= allowed and req <= set(value.keys()),
        "Evento de visión inválido",
    )
    return value


def _parse_iso_utc(raw: str) -> datetime:
    require(isinstance(raw, str) and TIMESTAMP_RE.match(raw) is not None, "Fecha del evento inválida")
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        require(False, "Fecha del evento inválida")
    require(parsed.tzinfo is not None and parsed.utcoffset() is not None, "Fecha del evento inválida")
    return aware(parsed)


def validate_tracked_event(data: object) -> datetime:
    obj = _exact_object(
        data,
        {"eventId", "analysisId", "tableId", "eventType", "occurredAt", "source", "payload"},
    )
    require(
        isinstance(obj["eventId"], str)
        and UUID_RE.match(obj["eventId"]) is not None
        and isinstance(obj["analysisId"], str)
        and UUID_RE.match(obj["analysisId"]) is not None,
        "ID de evento o análisis inválido",
    )
    table_id = obj["tableId"]
    require(isinstance(table_id, str) and 1 <= len(table_id.strip()) <= 200, "Mesa inválida")
    event_type = obj["eventType"]
    require(
        (event_type in ("table_unattended", "table_attended") and obj["source"] in SOURCES)
        or (event_type == "table_occupied" and obj["source"] == LIVE_SOURCE),
        "Tipo o fuente de visión inválido",
    )
    occurred_at = _parse_iso_utc(obj["occurredAt"])
    require(occurred_at <= utcnow() + timedelta(minutes=5), "El evento está en el futuro")
    payload = _exact_object(
        obj["payload"],
        {"inference", "frameIndex", "secondsSinceService", "reason"},
        {"inference", "frameIndex", "secondsSinceService"},
    )
    frame_index = payload["frameIndex"]
    seconds = payload["secondsSinceService"]
    require(
        payload["inference"] is True
        and type(frame_index) is int
        and 0 <= frame_index <= 1_000_000_000
        and not isinstance(seconds, bool)
        and isinstance(seconds, (int, float))
        and math.isfinite(seconds)
        and 0 <= seconds <= 86400,
        "Observación de visión inválida",
    )
    if event_type == "table_attended":
        require(payload.get("reason") in ("waiter_present", "table_empty"), "Motivo de cierre inválido")
    else:
        require("reason" not in payload, "Motivo de cierre inválido")
    return occurred_at


def _canonical_fingerprint(data: dict) -> str:
    return digest(json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=False))


def _track(db, rid, table_id, state, occurred_at, analysis_id, device_id):
    """Registra la última observación aplicada de la cámara sin tocar una alerta abierta."""
    if state:
        state.occurred_at = occurred_at
        state.analysis_id = analysis_id
        state.device_id = device_id
    else:
        db.add(
            VisionTracking(
                restaurant_id=rid,
                table_id=table_id,
                occurred_at=occurred_at,
                analysis_id=analysis_id,
                device_id=device_id,
                alert_id=None,
                previous_status=None,
            )
        )


def _occupy_from_camera(db: Session, rid: str, table: Table, occurred_at: datetime) -> str:
    """Abre la visita de una mesa libre que la cámara ve ocupada.

    La cámara nunca libera mesas: eso ocurre al cobrar en Gestión. Si la mesa ya
    está ocupada, en limpieza o bloqueada, la observación se registra sin efecto.
    """
    if table.status != "free":
        return "already_occupied"
    control = db.get(TableControl, table.id)
    if control is not None and control.restaurant_id == rid and control.availability != "ready":
        return "table_not_ready"
    visit = db.scalar(
        select(TableVisit).where(
            TableVisit.restaurant_id == rid,
            TableVisit.table_id == table.id,
            TableVisit.closed_at.is_(None),
        )
    )
    if not visit:
        db.add(TableVisit(restaurant_id=rid, table_id=table.id, opened_at=occurred_at))
    table.status = "occupied"
    table.occupied_at = occurred_at
    # El temporizador de atención empieza cuando se sientan, no cuando llega el evento.
    table.last_service_at = occurred_at
    return "applied"


def ingest_tracked_event(db: Session, rid: str, device: VisionDevice, data: object) -> dict:
    occurred_at = validate_tracked_event(data)
    assert isinstance(data, dict)
    fingerprint = _canonical_fingerprint(data)
    event_id = data["eventId"]
    analysis_id = data["analysisId"]
    table_id = data["tableId"].strip()
    event_type = data["eventType"]
    source = data["source"]
    payload = data["payload"]

    rest = catalog.restaurant(db, rid, lock=True)
    receipt = db.get(VisionReceipt, (rid, event_id))
    if receipt:
        require(
            receipt.fingerprint == fingerprint,
            "ID de evento ya registrado con otro contenido",
            409,
        )
        return {**json.loads(receipt.response_json), "duplicate": True}

    table = catalog.table(db, rid, table_id)
    state = db.get(VisionTracking, (rid, table.id))
    reason = "applied"
    if (
        (state and occurred_at <= aware(state.occurred_at))
        or (table.occupied_at and occurred_at <= aware(table.occupied_at))
        or (table.last_service_at and occurred_at <= aware(table.last_service_at))
    ):
        reason = "stale"

    received_at = utcnow()
    live = source == LIVE_SOURCE
    if reason == "applied" and event_type == "table_occupied":
        reason = _occupy_from_camera(db, rid, table, occurred_at)
        if reason == "applied":
            _track(db, rid, table.id, state, occurred_at, analysis_id, device.id)
    elif reason == "applied" and event_type == "table_unattended":
        active_alert = db.scalar(
            select(VisionEvent).where(
                VisionEvent.restaurant_id == rid,
                VisionEvent.table_id == table.id,
                VisionEvent.event_type == "table_unattended",
                VisionEvent.acknowledged_at.is_(None),
            )
        )
        if live and table.status == "free":
            reason = "table_free"
        elif live and payload["secondsSinceService"] < rest.threshold_seconds:
            reason = "below_threshold"
        elif live and active_alert is not None:
            reason = "alert_already_active"
        if reason == "applied":
            require(table.status != "free", "Ocupa la mesa desde Gestión antes de enviar una alerta", 409)
            require(
                payload["secondsSinceService"] >= rest.threshold_seconds,
                "La espera no alcanza el umbral del restaurante",
            )
            require(
                active_alert is None,
                "La mesa ya tiene una alerta activa; resuélvela antes de iniciar otro análisis",
                409,
            )
            severity = (
                "critical" if payload["secondsSinceService"] >= rest.threshold_seconds * 2 else "warning"
            )
            db.add(
                VisionEvent(
                    id=event_id,
                    restaurant_id=rid,
                    table_id=table.id,
                    event_type=event_type,
                    severity=severity,
                    source=source,
                    payload_json=json.dumps({**payload, "analysisId": analysis_id}),
                    occurred_at=occurred_at,
                )
            )
            previous_status = "occupied" if table.status == "waiting" else table.status
            table.status = "waiting"
            if state:
                state.occurred_at = occurred_at
                state.analysis_id = analysis_id
                state.device_id = device.id
                state.alert_id = event_id
                state.previous_status = previous_status
            else:
                db.add(
                    VisionTracking(
                        restaurant_id=rid,
                        table_id=table.id,
                        occurred_at=occurred_at,
                        analysis_id=analysis_id,
                        device_id=device.id,
                        alert_id=event_id,
                        previous_status=previous_status,
                    )
                )
    elif reason == "applied":
        if (
            not state
            or not state.alert_id
            or state.analysis_id != analysis_id
            or state.device_id != device.id
        ):
            reason = "no_matching_alert"
            if not state:
                db.add(
                    VisionTracking(
                        restaurant_id=rid,
                        table_id=table.id,
                        occurred_at=occurred_at,
                        analysis_id=analysis_id,
                        device_id=device.id,
                        alert_id=None,
                        previous_status=None,
                    )
                )
            elif not state.alert_id:
                state.occurred_at = occurred_at
                state.analysis_id = analysis_id
                state.device_id = device.id
        else:
            alert = db.scalar(
                select(VisionEvent).where(
                    VisionEvent.id == state.alert_id,
                    VisionEvent.restaurant_id == rid,
                )
            )
            if not alert or alert.acknowledged_at is not None:
                reason = "operational_change"
            else:
                alert.acknowledged_at = received_at
                if table.status == "waiting":
                    table.status = state.previous_status or "occupied"
                if payload["reason"] == "waiter_present":
                    table.last_service_at = occurred_at
                    visit = db.scalar(
                        select(TableVisit).where(
                            TableVisit.restaurant_id == rid,
                            TableVisit.table_id == table.id,
                            TableVisit.closed_at.is_(None),
                        )
                    )
                    if visit and visit.first_service_at is None:
                        visit.first_service_at = occurred_at
                db.add(
                    VisionEvent(
                        id=event_id,
                        restaurant_id=rid,
                        table_id=table.id,
                        event_type=event_type,
                        severity="info",
                        source=source,
                        payload_json=json.dumps({**payload, "analysisId": analysis_id}),
                        occurred_at=occurred_at,
                        acknowledged_at=received_at,
                    )
                )
            state.occurred_at = occurred_at
            state.alert_id = None

    result = {"eventId": event_id, "duplicate": False, "applied": reason == "applied", "reason": reason}
    db.add(
        VisionReceipt(
            restaurant_id=rid,
            event_id=event_id,
            device_id=device.id,
            fingerprint=fingerprint,
            response_json=json.dumps(result),
            received_at=received_at,
        )
    )
    db.flush()
    return result
