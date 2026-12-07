"""Grabaciones de cámara tipo videovigilancia: bloques MP4 por restaurante.

Se guardan en disco (`recordings_directory/<restaurante>/<AAAA-MM-DD>/`), con
un JSON de metadatos al lado, sin tablas nuevas. Cada subida purga lo que pasó
la retención (`recordings_retention_hours`) y, si se excede el espacio
(`recordings_max_gb`), los bloques más antiguos.
"""

import json
import re
import shutil
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import Lock
from uuid import uuid4

from restaurant_backend.core.errors import require
from restaurant_backend.core.security import timestamp, utcnow

MAX_SEGMENT_BYTES = 50 * 1024 * 1024
MAX_SEGMENT_SECONDS = 600
ID_RE = re.compile(r"^\d{8}T\d{6}Z-[0-9a-f]{8}$")
TIMESTAMP_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$")
_lock = Lock()


def _time(raw: str | None, message: str) -> datetime:
    require(isinstance(raw, str) and TIMESTAMP_RE.fullmatch(raw) is not None, message)
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00")).astimezone(UTC)
    except (OverflowError, ValueError):
        require(False, message)


def _rid_dir(root: Path, rid: str) -> Path:
    # Los IDs de restaurante son cortos o UUID; se normalizan para no salir del directorio.
    safe = re.sub(r"[^A-Za-z0-9_-]", "_", rid)
    return Path(root) / safe


def is_mp4(data: bytes) -> bool:
    return len(data) >= 12 and data[4:8] == b"ftyp"


def save(root: Path, rid: str, camera_id: str, data: bytes, started: str, ended: str, frames: str) -> dict:
    started_at = _time(started, "Inicio de grabación inválido")
    ended_at = _time(ended, "Fin de grabación inválido")
    now = utcnow()
    require(started_at <= ended_at, "La grabación termina antes de empezar")
    require(
        (ended_at - started_at).total_seconds() <= MAX_SEGMENT_SECONDS, "Bloque de grabación demasiado largo"
    )
    require(ended_at <= now + timedelta(minutes=1), "La grabación está en el futuro")
    require(frames.isdigit() and 0 < int(frames) <= 100_000, "Número de cuadros inválido")
    require(is_mp4(data), "El archivo no es un MP4")
    recording_id = started_at.strftime("%Y%m%dT%H%M%SZ") + "-" + uuid4().hex[:8]
    folder = _rid_dir(root, rid) / started_at.strftime("%Y-%m-%d")
    meta = {
        "id": recording_id,
        "cameraId": camera_id,
        "startedAt": timestamp(started_at),
        "endedAt": timestamp(ended_at),
        "frames": int(frames),
        "sizeBytes": len(data),
    }
    with _lock:
        folder.mkdir(parents=True, exist_ok=True)
        (folder / (recording_id + ".mp4")).write_bytes(data)
        (folder / (recording_id + ".json")).write_text(json.dumps(meta), encoding="utf-8")
    return meta


def _all(root: Path, rid: str) -> list[tuple[Path, dict]]:
    base = _rid_dir(root, rid)
    if not base.is_dir():
        return []
    items = []
    for meta_path in base.glob("*/*.json"):
        try:
            items.append((meta_path, json.loads(meta_path.read_text(encoding="utf-8"))))
        except (OSError, ValueError):
            continue
    items.sort(key=lambda item: item[1].get("startedAt", ""))
    return items


def purge(root: Path, rid: str, retention_hours: int, max_bytes: int) -> int:
    """Borra lo vencido y, si se pasa del espacio, lo más antiguo. Devuelve cuántos borró."""
    removed = 0
    limit = timestamp(utcnow() - timedelta(hours=retention_hours))
    with _lock:
        items = _all(root, rid)
        total = sum(meta.get("sizeBytes", 0) for _, meta in items)
        for meta_path, meta in items:
            if meta.get("endedAt", "") >= limit and total <= max_bytes:
                break
            meta_path.with_suffix(".mp4").unlink(missing_ok=True)
            meta_path.unlink(missing_ok=True)
            total -= meta.get("sizeBytes", 0)
            removed += 1
        base = _rid_dir(root, rid)
        if base.is_dir():
            for day in base.iterdir():
                if day.is_dir() and not any(day.iterdir()):
                    shutil.rmtree(day, ignore_errors=True)
    return removed


def listing(root: Path, rid: str, since: str | None, until: str | None) -> dict:
    """Bloques que se traslapan con [since, until]; por defecto, las últimas 24 h.

    Gestión manda los límites del día en la hora local del restaurante.
    """
    end = _time(until, "Fin del rango inválido") if until else utcnow()
    start = _time(since, "Inicio del rango inválido") if since else end - timedelta(hours=24)
    require(start <= end and end - start <= timedelta(days=31), "Rango de fechas inválido")
    low, high = timestamp(start), timestamp(end)
    items = [
        meta
        for _, meta in _all(root, rid)
        if meta.get("endedAt", "") >= low and meta.get("startedAt", "") <= high
    ]
    return {"since": low, "until": high, "recordings": items[::-1]}


def path_for(root: Path, rid: str, recording_id: str) -> Path:
    require(ID_RE.fullmatch(recording_id) is not None, "Grabación no encontrada", 404)
    day = f"{recording_id[0:4]}-{recording_id[4:6]}-{recording_id[6:8]}"
    path = _rid_dir(root, rid) / day / (recording_id + ".mp4")
    require(path.is_file(), "Grabación no encontrada", 404)
    return path
