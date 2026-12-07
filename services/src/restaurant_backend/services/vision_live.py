import base64
import binascii
import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from threading import Lock
from time import monotonic

from restaurant_backend.core.errors import require
from restaurant_backend.core.security import timestamp, utcnow

MAX_JPEG_BYTES = 700_000
MAX_BODY_BYTES = 1_870_000
MAX_AGE = timedelta(seconds=5)
MAX_CLOCK_SKEW = timedelta(seconds=1)
MAX_RESTAURANTS = 32
MIN_INTERVAL = 0.2
SEQ_MAX = 9_007_199_254_740_991
TIMESTAMP = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})")
ANALYSIS_STATES = ("disabled", "pending", "ready", "degraded")
SOURCES = ("sample", "usb", "webcam", "rtsp")
REQUIRED_FIELDS = {"source", "capturedAt", "jpeg"}
OPTIONAL_FIELDS = {"annotatedJpeg", "frameSeq", "analysisStatus", "sourceLabel"}
JPEG_SOF = {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF}


def jpeg_size(value: object) -> tuple[int, int]:
    require(isinstance(value, str) and value, "Se requiere un JPEG en base64")
    require(len(value) <= 4 * ((MAX_JPEG_BYTES + 2) // 3), "JPEG demasiado grande", 413)
    try:
        data = base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError):
        require(False, "JPEG en base64 inválido")
    require(len(data) <= MAX_JPEG_BYTES, "JPEG demasiado grande", 413)
    require(data.startswith(b"\xff\xd8") and data.rstrip(b"\x00").endswith(b"\xff\xd9"), "JPEG inválido")
    pos = 2
    while pos + 4 <= len(data) and data[pos] == 0xFF:
        pos += 1
        while pos < len(data) and data[pos] == 0xFF:
            pos += 1
        if pos + 3 > len(data):
            break
        marker = data[pos]
        length = int.from_bytes(data[pos + 1 : pos + 3], "big")
        if length < 2 or pos + 1 + length > len(data) or marker in (0xDA, 0xD9):
            break
        if marker in JPEG_SOF and length >= 8:
            height = int.from_bytes(data[pos + 4 : pos + 6], "big")
            width = int.from_bytes(data[pos + 6 : pos + 8], "big")
            require(0 < width <= 4096 and 0 < height <= 4096, "Dimensiones de JPEG inválidas")
            return width, height
        pos += 1 + length
    require(False, "JPEG sin dimensiones válidas")


def validate_frame(data: object) -> tuple[dict, datetime]:
    require(
        isinstance(data, dict) and REQUIRED_FIELDS <= data.keys() <= REQUIRED_FIELDS | OPTIONAL_FIELDS,
        "Cuadro de visión inválido",
    )
    require(data["source"] in SOURCES, "Fuente de visión inválida")
    raw = data["capturedAt"]
    require(isinstance(raw, str) and TIMESTAMP.fullmatch(raw), "Fecha de captura inválida")
    try:
        captured_at = datetime.fromisoformat(raw.replace("Z", "+00:00")).astimezone(UTC)
    except (OverflowError, ValueError):
        require(False, "Fecha de captura inválida")
    analysis = data.get("analysisStatus", "ready" if "annotatedJpeg" in data else "pending")
    require(analysis in ANALYSIS_STATES, "Estado de análisis inválido")
    require((analysis == "ready") == ("annotatedJpeg" in data), "La anotación requiere análisis listo")
    if "frameSeq" in data:
        require(type(data["frameSeq"]) is int and 0 <= data["frameSeq"] <= SEQ_MAX, "Secuencia inválida")
    if "sourceLabel" in data:
        label = data["sourceLabel"]
        require(isinstance(label, str) and 0 < len(label.strip()) <= len(label) <= 80, "Etiqueta inválida")
    size = jpeg_size(data["jpeg"])
    if "annotatedJpeg" in data:
        require(jpeg_size(data["annotatedJpeg"]) == size, "La anotación debe usar el tamaño del original")
    return {**data, "analysisStatus": analysis, "capturedAt": timestamp(captured_at)}, captured_at


@dataclass(frozen=True)
class LiveFrame:
    camera_id: str
    captured_at: datetime
    expires_at: datetime
    received: float
    payload: dict


class LiveVision:
    def __init__(self):
        self.frames: dict[str, LiveFrame] = {}
        self.lock = Lock()

    def publish(self, rid: str, camera_id: str, payload: dict, captured_at: datetime) -> None:
        with self.lock:
            now = utcnow()
            received = monotonic()
            require(captured_at <= now + MAX_CLOCK_SKEW, "La captura está en el futuro")
            require(captured_at > now - MAX_AGE, "Cuadro de visión vencido", 409)
            self.frames = {key: frame for key, frame in self.frames.items() if frame.expires_at > now}
            current = self.frames.get(rid)
            if current:
                require(current.camera_id == camera_id, "Otra cámara tiene señal activa", 409)
                sequence, previous_sequence = payload.get("frameSeq"), current.payload.get("frameSeq")
                require(
                    captured_at > current.captured_at
                    and (sequence is None or previous_sequence is None or sequence > previous_sequence),
                    "Cuadro de visión fuera de orden",
                    409,
                )
                require(received - current.received >= MIN_INTERVAL, "Cadencia de publicación excedida", 429)
            else:
                require(len(self.frames) < MAX_RESTAURANTS, "Búfer de visión ocupado", 503)
            self.frames[rid] = LiveFrame(
                camera_id,
                captured_at,
                min(now, captured_at) + MAX_AGE,
                received,
                payload,
            )

    def latest(self, rid: str) -> dict | None:
        with self.lock:
            now = utcnow()
            frame = self.frames.get(rid)
            if frame is None:
                return None
            if frame.expires_at <= now:
                del self.frames[rid]
                return None
            return {
                **frame.payload,
                "restaurantId": rid,
                "cameraId": frame.camera_id,
                "expiresAt": timestamp(frame.expires_at),
                "expiresInMs": int((frame.expires_at - now).total_seconds() * 1000),
            }

    def revoke(self, rid: str, camera_id: str) -> None:
        with self.lock:
            frame = self.frames.get(rid)
            if frame and frame.camera_id == camera_id:
                del self.frames[rid]
