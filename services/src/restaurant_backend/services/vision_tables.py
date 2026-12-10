"""Último estado de mesas calculado por la cámara (conteo, ocupación y espera).

Se guarda en memoria, como el cuadro en vivo: es una vista del momento, no un
registro. Las alertas y aperturas de mesa sí se persisten por `/vision/ingest`.
"""

import math
from datetime import UTC, datetime, timedelta
from threading import Lock

from restaurant_backend.core.errors import require
from restaurant_backend.core.security import timestamp, utcnow
from restaurant_backend.services.vision_live import MAX_CLOCK_SKEW, TIMESTAMP, jpeg_size

MAX_TABLES = 200
MAX_AGE = timedelta(minutes=10)
MAX_RESTAURANTS = 32
# "attended": ocupada y un mesero acaba de pasar (la cámara lo muestra unos segundos).
STATES = ("free", "occupied", "attended", "unattended")
FIELDS = {"capturedAt", "counts", "tables"}
OPTIONAL = {"annotatedJpeg", "frameSeq"}
TABLE_FIELDS = {"tableId", "label", "state", "customers", "waiters", "secondsSinceService"}
TABLE_OPTIONAL = {"occupiedSince"}


def _count(value: object, upper: int) -> bool:
    return type(value) is int and 0 <= value <= upper


def _time(raw: object, message: str) -> datetime:
    require(isinstance(raw, str) and TIMESTAMP.fullmatch(raw) is not None, message)
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00")).astimezone(UTC)
    except (OverflowError, ValueError):
        require(False, message)


def validate_state(data: object, table_ids: set[str]) -> tuple[dict, datetime]:
    require(
        isinstance(data, dict) and FIELDS <= data.keys() <= FIELDS | OPTIONAL,
        "Estado de mesas inválido",
    )
    captured_at = _time(data["capturedAt"], "Fecha del estado de mesas inválida")
    now = utcnow()
    require(captured_at <= now + MAX_CLOCK_SKEW, "El estado de mesas está en el futuro")
    require(captured_at > now - MAX_AGE, "Estado de mesas vencido", 409)
    if "frameSeq" in data:
        require(_count(data["frameSeq"], 9_007_199_254_740_991), "Secuencia inválida")

    tables = data["tables"]
    require(isinstance(tables, list) and len(tables) <= MAX_TABLES, "Lista de mesas inválida")
    seen: set[str] = set()
    clean = []
    for item in tables:
        require(
            isinstance(item, dict) and TABLE_FIELDS <= item.keys() <= TABLE_FIELDS | TABLE_OPTIONAL,
            "Mesa del estado inválida",
        )
        tid = item["tableId"]
        require(isinstance(tid, str) and tid in table_ids and tid not in seen, "Mesa del estado desconocida")
        seen.add(tid)
        label = item["label"]
        seconds = item["secondsSinceService"]
        require(
            isinstance(label, str)
            and 0 < len(label) <= 80
            and item["state"] in STATES
            and _count(item["customers"], 100)
            and _count(item["waiters"], 100)
            and not isinstance(seconds, bool)
            and isinstance(seconds, (int, float))
            and math.isfinite(seconds)
            and 0 <= seconds <= 86400,
            "Mesa del estado inválida",
        )
        row = {key: item[key] for key in TABLE_FIELDS}
        if "occupiedSince" in item:
            row["occupiedSince"] = timestamp(_time(item["occupiedSince"], "Fecha de ocupación inválida"))
        clean.append(row)

    counts = data["counts"]
    expected = {
        "tables": len(clean),
        "occupied": sum(1 for t in clean if t["state"] != "free"),
        "free": sum(1 for t in clean if t["state"] == "free"),
        "unattended": sum(1 for t in clean if t["state"] == "unattended"),
    }
    require(counts == expected, "El conteo no coincide con las mesas")

    result = {"capturedAt": timestamp(captured_at), "counts": expected, "tables": clean}
    if "frameSeq" in data:
        result["frameSeq"] = data["frameSeq"]
    if "annotatedJpeg" in data:
        jpeg_size(data["annotatedJpeg"])
        result["annotatedJpeg"] = data["annotatedJpeg"]
    return result, captured_at


class TableStates:
    def __init__(self):
        self.items: dict[str, tuple[str, datetime, dict]] = {}
        self.lock = Lock()

    def publish(self, rid: str, camera_id: str, state: dict, captured_at: datetime) -> None:
        with self.lock:
            now = utcnow()
            self.items = {k: v for k, v in self.items.items() if v[1] > now - MAX_AGE}
            current = self.items.get(rid)
            if current:
                require(captured_at > current[1], "Estado de mesas fuera de orden", 409)
            else:
                require(len(self.items) < MAX_RESTAURANTS, "Búfer de visión ocupado", 503)
            self.items[rid] = (camera_id, captured_at, state)

    def latest(self, rid: str) -> tuple[str, dict] | None:
        with self.lock:
            item = self.items.get(rid)
            if item is None:
                return None
            if item[1] <= utcnow() - MAX_AGE:
                del self.items[rid]
                return None
            return item[0], item[2]

    def revoke(self, rid: str, camera_id: str) -> None:
        with self.lock:
            item = self.items.get(rid)
            if item and item[0] == camera_id:
                del self.items[rid]
