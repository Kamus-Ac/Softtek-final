"""Ocupación de mesas y temporizador de atención para Visión en vivo.

Solo biblioteca estándar. Recibe, por cada cuadro analizado, cuántos clientes y
meseros hay dentro de la zona de cada mesa (calculado por `live_sam.py` con las
máscaras de SAM 2.1) y decide:

- si la mesa está libre u ocupada, con histéresis para no parpadear cuando una
  máscara se pierde un cuadro;
- cuánto tiempo lleva sin que un mesero pase por la mesa;
- cuándo abrir y cerrar la alerta "mesa desatendida" (por defecto 15 min, pero
  el umbral real lo da el restaurante en `/vision/config`).

El tiempo es el de captura de cada cuadro (`captured_at`), no el de proceso,
porque SAM en CPU va retrasado respecto de la cámara.
"""

import math
from dataclasses import dataclass, field
from datetime import datetime, timezone
from uuid import UUID, uuid5

DEFAULT_THRESHOLD_SEC = 15 * 60
DEFAULT_OCCUPY_AFTER_SEC = 10.0
DEFAULT_FREE_AFTER_SEC = 60.0
DEFAULT_MIN_OVERLAP = 0.15
DEFAULT_ATTENDED_SHOW_SEC = 30.0
LIVE_SOURCE = "sam2-live"


def parse_time(value: str) -> float:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("La fecha de captura debe incluir zona horaria")
    return parsed.timestamp()


def iso_time(seconds: float) -> str:
    return (
        datetime.fromtimestamp(seconds, timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


def point_in_polygon(x: float, y: float, polygon: list[list[float]]) -> bool:
    inside = False
    n = len(polygon)
    for i in range(n):
        x1, y1 = polygon[i]
        x2, y2 = polygon[(i + 1) % n]
        if (y1 > y) != (y2 > y):
            cross = x1 + (y - y1) * (x2 - x1) / (y2 - y1)
            if x < cross:
                inside = not inside
    return inside


@dataclass(frozen=True)
class TableZone:
    table_id: str
    label: str
    polygon: list[list[float]]  # píxeles del cuadro


def zones_from_config(config: dict, width: int, height: int) -> list[TableZone]:
    """Convierte las zonas normalizadas (0..1) de `/vision/config` a píxeles del cuadro."""
    if width <= 0 or height <= 0:
        raise ValueError("Ancho y alto del cuadro deben ser positivos")
    labels = {t["id"]: t.get("label") or t["id"] for t in config.get("tables", [])}
    zones = []
    for zone in config.get("zones", []):
        table_id = zone["tableId"]
        if table_id not in labels:
            continue
        points = [[float(x) * width, float(y) * height] for x, y in zone["points"]]
        if len(points) >= 3:
            zones.append(TableZone(table_id, str(labels[table_id]), points))
    zones.sort(key=lambda z: (z.label, z.table_id))
    return zones


@dataclass(frozen=True)
class PersonObservation:
    """Una persona segmentada por SAM en un cuadro.

    `overlaps` es la fracción de su máscara que cae dentro de cada zona (por ID de
    mesa). Si no se conoce, se usa `centroid` contra el polígono.
    """

    obj_id: int
    role: str  # "customer" | "waiter"
    centroid: tuple[float, float] | None = None
    overlaps: dict[str, float] = field(default_factory=dict)


def assign_people(
    people: list[PersonObservation], zones: list[TableZone], *, min_overlap: float = DEFAULT_MIN_OVERLAP
) -> dict[str, dict[str, int]]:
    """Cuenta clientes y meseros por mesa. Cada persona cuenta en una sola mesa."""
    counts = {z.table_id: {"customers": 0, "waiters": 0} for z in zones}
    for person in people:
        best, best_score = None, 0.0
        for zone in zones:
            score = person.overlaps.get(zone.table_id)
            if score is None and person.centroid is not None:
                score = 1.0 if point_in_polygon(*person.centroid, zone.polygon) else 0.0
            if score is not None and score >= min_overlap and score > best_score:
                best, best_score = zone.table_id, score
        if best is not None:
            key = "waiters" if person.role == "waiter" else "customers"
            counts[best][key] += 1
    return counts


@dataclass
class TableMonitor:
    table_id: str
    label: str
    threshold_sec: float = DEFAULT_THRESHOLD_SEC
    occupy_after_sec: float = DEFAULT_OCCUPY_AFTER_SEC
    free_after_sec: float = DEFAULT_FREE_AFTER_SEC
    occupied: bool = False
    customers: int = 0
    waiters: int = 0
    seen_since: float | None = None  # primer cuadro con clientes (aún sin confirmar)
    empty_since: float | None = None  # primer cuadro sin clientes con la mesa ocupada
    occupied_since: float | None = None
    last_service: float | None = None
    alert_active: bool = False
    last_time: float | None = None
    # Si al arrancar el análisis ya hay gente sentada, la mesa se marca ocupada en el
    # primer cuadro, sin esperar `occupy_after_sec`. No sabemos cuándo se sentaron, así
    # que el temporizador de atención cuenta desde ese primer cuadro.
    occupy_on_start: bool = False
    # Tras pasar un mesero, la mesa se muestra «atendida» mientras siga ahí y
    # `attended_show_sec` segundos después; luego vuelve a «ocupada».
    attended_show_sec: float = DEFAULT_ATTENDED_SHOW_SEC
    last_waiter: float | None = None

    def seconds_since_service(self, now: float) -> float:
        if not self.occupied or self.last_service is None:
            return 0.0
        return max(0.0, now - self.last_service)

    def observe(self, now: float, customers: int, waiters: int) -> list[dict]:
        if self.last_time is not None and now <= self.last_time:
            return []  # cuadro repetido o fuera de orden
        first = self.last_time is None
        self.last_time = now
        self.customers, self.waiters = customers, waiters
        events: list[dict] = []

        if waiters > 0 and self.occupied:
            self.last_service = self.last_waiter = now
            if self.alert_active:
                self.alert_active = False
                events.append(self._event("table_attended", now, reason="waiter_present"))

        if customers > 0:
            self.empty_since = None
            if not self.occupied:
                if self.seen_since is None:
                    self.seen_since = now
                if (first and self.occupy_on_start) or now - self.seen_since >= self.occupy_after_sec:
                    self.occupied = True
                    self.occupied_since = self.seen_since
                    # El temporizador arranca al sentarse; si ya hay mesero, arranca ahora.
                    self.last_service = now if waiters > 0 else self.seen_since
                    if waiters > 0:
                        self.last_waiter = now
                    self.seen_since = None
                    events.append(self._event("table_occupied", now))
        else:
            self.seen_since = None
            if self.occupied:
                if self.empty_since is None:
                    self.empty_since = now
                if now - self.empty_since >= self.free_after_sec:
                    if self.alert_active:
                        self.alert_active = False
                        events.append(self._event("table_attended", now, reason="table_empty"))
                    events.append(self._event("table_freed", now))
                    self.occupied = False
                    self.occupied_since = self.last_service = self.empty_since = self.last_waiter = None

        if self.occupied and not self.alert_active and self.seconds_since_service(now) >= self.threshold_sec:
            self.alert_active = True
            events.append(self._event("table_unattended", now))
        return events

    def state(self, now: float | None = None) -> str:
        if self.alert_active:
            return "unattended"
        if not self.occupied:
            return "free"
        if (
            now is not None
            and self.last_waiter is not None
            and now - self.last_waiter <= self.attended_show_sec
        ):
            return "attended"
        return "occupied"

    def snapshot(self, now: float) -> dict:
        item = {
            "tableId": self.table_id,
            "label": self.label,
            "state": self.state(now),
            "customers": self.customers,
            "waiters": self.waiters,
            "secondsSinceService": round(self.seconds_since_service(now), 1),
        }
        if self.occupied_since is not None:
            item["occupiedSince"] = iso_time(self.occupied_since)
        return item

    def _event(self, kind: str, now: float, reason: str | None = None) -> dict:
        event = {
            "type": kind,
            "tableId": self.table_id,
            "label": self.label,
            "at": now,
            "secondsSinceService": round(self.seconds_since_service(now), 3),
            "customers": self.customers,
            "waiters": self.waiters,
        }
        if reason:
            event["reason"] = reason
        return event


class RestaurantMonitor:
    """Agrupa los monitores de todas las mesas calibradas de un restaurante."""

    def __init__(
        self,
        zones: list[TableZone],
        *,
        threshold_sec: float = DEFAULT_THRESHOLD_SEC,
        occupy_after_sec: float = DEFAULT_OCCUPY_AFTER_SEC,
        free_after_sec: float = DEFAULT_FREE_AFTER_SEC,
        min_overlap: float = DEFAULT_MIN_OVERLAP,
        occupy_on_start: bool = False,
        attended_show_sec: float = DEFAULT_ATTENDED_SHOW_SEC,
    ) -> None:
        if not math.isfinite(threshold_sec) or threshold_sec <= 0:
            raise ValueError("El umbral debe ser positivo")
        if not zones:
            raise ValueError("No hay mesas con zona calibrada; dibújalas en Gestión > Visión y zonas")
        self.zones = zones
        self.threshold_sec = threshold_sec
        self.min_overlap = min_overlap
        self.tables = {
            z.table_id: TableMonitor(
                z.table_id,
                z.label,
                threshold_sec,
                occupy_after_sec,
                free_after_sec,
                occupy_on_start=occupy_on_start,
                attended_show_sec=attended_show_sec,
            )
            for z in zones
        }
        self.last_time: float | None = None
        self.last_frame_seq: int | None = None

    def observe(
        self, captured_at: str, people: list[PersonObservation], frame_seq: int | None = None
    ) -> list[dict]:
        now = parse_time(captured_at)
        counts = assign_people(people, self.zones, min_overlap=self.min_overlap)
        events: list[dict] = []
        for table_id, monitor in self.tables.items():
            c = counts[table_id]
            for event in monitor.observe(now, c["customers"], c["waiters"]):
                event["frameSeq"] = frame_seq
                events.append(event)
        self.last_time = now
        self.last_frame_seq = frame_seq
        return events

    def snapshot(self) -> dict:
        now = self.last_time
        tables = [m.snapshot(now if now is not None else 0.0) for m in self.tables.values()]
        return {
            "capturedAt": iso_time(now) if now is not None else None,
            "counts": {
                "tables": len(tables),
                "occupied": sum(1 for t in tables if t["state"] != "free"),
                "free": sum(1 for t in tables if t["state"] == "free"),
                "unattended": sum(1 for t in tables if t["state"] == "unattended"),
            },
            "tables": tables,
        }


def api_event(event: dict, *, analysis_id: str) -> dict | None:
    """Convierte un evento del monitor al contrato de `/vision/ingest`.

    `table_freed` no se envía: la cámara no libera mesas en Gestión (eso pasa al
    cobrar). Solo cierra la alerta con `table_attended` + `table_empty`.
    """
    if event["type"] == "table_freed":
        return None
    analysis = UUID(str(analysis_id))
    occurred = iso_time(event["at"])
    seq = event.get("frameSeq")
    payload = {
        "inference": True,
        "frameIndex": int(seq) if isinstance(seq, int) and seq >= 0 else 0,
        "secondsSinceService": min(86400.0, round(float(event["secondsSinceService"]), 3)),
    }
    if event["type"] == "table_attended":
        payload["reason"] = event["reason"]
    return {
        "eventId": str(uuid5(analysis, f"{event['tableId']}:{occurred}:{event['type']}")),
        "analysisId": str(analysis),
        "tableId": event["tableId"],
        "eventType": event["type"],
        "occurredAt": occurred,
        "source": LIVE_SOURCE,
        "payload": payload,
    }
