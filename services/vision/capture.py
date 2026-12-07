"""Fuentes de captura local para Visión en vivo (simulacion.1 y digiCamControl).

Solo biblioteca estándar de Python. Mantiene el control de digiCamControl
restringido exclusivamente a loopback y evita fechar como nuevo un cuadro
repetido o cuya frescura no pueda confirmarse.
"""

import hashlib
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

MAX_JPEG_BYTES = 700_000
DEFAULT_DIGICAM_URL = "http://127.0.0.1:5513/liveview.jpg"
DEFAULT_SAMPLE_DIR = Path(__file__).resolve().parents[2] / "simulacion.1" / "simulacion"


class CaptureError(Exception):
    """Error de captura o configuración sin exponer credenciales."""


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise CaptureError("La fuente de captura redirige la petición; usa la URL local directa")


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def validate_jpeg(data: bytes, max_bytes: int = MAX_JPEG_BYTES) -> None:
    if not data or len(data) > max_bytes:
        raise CaptureError(f"JPEG vacío o excede el límite de {max_bytes} bytes ({len(data)} bytes)")
    if not (data.startswith(b"\xff\xd8") and data.rstrip(b"\x00").endswith(b"\xff\xd9")):
        raise CaptureError("La respuesta no contiene un JPEG válido")


def validate_loopback_url(url: str) -> str:
    parsed = urlsplit(url)
    if parsed.scheme != "http" or parsed.hostname not in ("127.0.0.1", "localhost", "::1"):
        raise CaptureError("digiCamControl solo puede consultarse por HTTP en loopback (127.0.0.1/localhost)")
    if parsed.username or parsed.password:
        raise CaptureError("No incluyas credenciales en la URL de captura")
    return url


@dataclass(frozen=True)
class CapturedFrame:
    seq: int
    source: str  # "sample" | "usb" | "webcam" | "rtsp"
    source_label: str
    captured_at: str
    jpeg: bytes
    digest: str
    signal: str = "live"  # "live" | "still" | "stale" | "liveview_off" | "disconnected"
    file_index: int | None = None


class SampleFrameSource:
    """Fuente de prueba basada en los JPEG numerados de simulacion.1 a cadencia configurable."""

    def __init__(
        self,
        frames_dir: Path = DEFAULT_SAMPLE_DIR,
        *,
        fps: float = 4.0,
        loop: bool = True,
        max_bytes: int = MAX_JPEG_BYTES,
        label: str = "simulacion.1 (prueba)",
    ) -> None:
        if fps <= 0 or fps > 30:
            raise CaptureError("fps debe estar entre 0 y 30")
        self.frames_dir = Path(frames_dir)
        if not self.frames_dir.is_dir():
            raise CaptureError(f"No se encontró la carpeta de cuadros: {self.frames_dir}")
        self.paths = sorted(
            (p for p in self.frames_dir.iterdir() if p.is_file() and p.suffix.lower() in (".jpg", ".jpeg")),
            key=lambda p: int(p.stem),
        )
        if not self.paths:
            raise CaptureError(f"No hay archivos JPEG numerados en {self.frames_dir}")
        self.fps = fps
        self.loop = loop
        self.max_bytes = max_bytes
        self.label = label
        self._index = 0
        self._seq = 0

    def next_frame(self) -> CapturedFrame | None:
        if self._index >= len(self.paths):
            if not self.loop:
                return None
            self._index = 0
        file_idx = self._index
        data = self.paths[file_idx].read_bytes()
        validate_jpeg(data, self.max_bytes)
        frame = CapturedFrame(
            seq=self._seq,
            source="sample",
            source_label=self.label,
            captured_at=utc_now_iso(),
            jpeg=data,
            digest=hashlib.sha256(data).hexdigest(),
            signal="live",
            file_index=file_idx,
        )
        self._index += 1
        self._seq += 1
        return frame


class DigiCamControlSource:
    """Fuente USB vía interfaz web local de digiCamControl (http://127.0.0.1:5513/liveview.jpg).

    - Detecta desconexión USB / cierre del servidor (URLError / timeout / HTTP 5xx / 404).
    - Detecta salida de Live View o último JPEG congelado comparando SHA-256 + señal de estado
      opcional (`status_url`), evitando fechar como nuevo un cuadro repetido más allá de `stale_after`.
    - Aplica backoff exponencial acotado ante fallos consecutivos.
    """

    def __init__(
        self,
        url: str = DEFAULT_DIGICAM_URL,
        *,
        status_url: str | None = None,
        timeout: float = 2.0,
        max_bytes: int = MAX_JPEG_BYTES,
        stale_after: float = 4.0,
        min_backoff: float = 0.25,
        max_backoff: float = 5.0,
        label: str = "Nikon D3200 / digiCamControl (USB)",
        clock=time.monotonic,
    ) -> None:
        self.url = validate_loopback_url(url)
        self.status_url = validate_loopback_url(status_url) if status_url else None
        self.timeout = timeout
        self.max_bytes = max_bytes
        self.stale_after = stale_after
        self.min_backoff = min_backoff
        self.max_backoff = max_backoff
        self.label = label
        self._clock = clock
        self._opener = build_opener(_NoRedirect())
        self._seq = 0
        self._last_digest: str | None = None
        self._last_change_mono: float | None = None
        self._last_captured_at: str | None = None
        self._consecutive_failures = 0
        self.last_signal: str = "initializing"
        self.last_error: str | None = None

    @property
    def next_retry_delay(self) -> float:
        if self._consecutive_failures <= 0:
            return 0.0
        return min(self.max_backoff, self.min_backoff * (2 ** (self._consecutive_failures - 1)))

    def _check_liveview_status(self) -> str | None:
        """Consulta opcional de estado para distinguir escena inmóvil de Live View apagado."""
        if not self.status_url:
            return None
        try:
            req = Request(self.status_url, headers={"Accept": "text/plain, application/json"})
            with self._opener.open(req, timeout=self.timeout) as resp:
                text = resp.read(4096).decode("utf-8", errors="ignore").strip().lower()
            if any(flag in text for flag in ("false", "off", "disconnected", "inactive", "closed", "0")):
                return "liveview_off"
            if any(flag in text for flag in ("true", "on", "active", "live", "1")):
                return "live"
        except (HTTPError, URLError, TimeoutError, OSError, CaptureError):
            return "disconnected"
        return None

    def next_frame(self) -> CapturedFrame | None:
        """Obtiene un cuadro fresco o devuelve None si la señal está caída, apagada o congelada."""
        req = Request(self.url, headers={"Cache-Control": "no-cache"})
        try:
            with self._opener.open(req, timeout=self.timeout) as resp:
                content_type = (resp.headers.get("Content-Type") or "").lower()
                if content_type and "jpeg" not in content_type and "jpg" not in content_type:
                    raise CaptureError(f"Tipo de contenido inesperado: {content_type}")
                raw = resp.read(self.max_bytes + 1)
        except HTTPError as err:
            self._consecutive_failures += 1
            self.last_signal = "liveview_off" if err.code in (404, 409, 410, 503) else "disconnected"
            self.last_error = f"digiCamControl respondió HTTP {err.code}"
            return None
        except (URLError, TimeoutError, ConnectionError, OSError) as err:
            self._consecutive_failures += 1
            self.last_signal = "disconnected"
            self.last_error = f"Sin conexión con digiCamControl: {err}"
            return None
        except CaptureError as err:
            self._consecutive_failures += 1
            self.last_signal = "disconnected"
            self.last_error = str(err)
            return None

        try:
            validate_jpeg(raw, self.max_bytes)
        except CaptureError as err:
            self._consecutive_failures += 1
            self.last_signal = "liveview_off"
            self.last_error = str(err)
            return None

        now_mono = self._clock()
        digest = hashlib.sha256(raw).hexdigest()
        if digest != self._last_digest:
            self._last_digest = digest
            self._last_change_mono = now_mono
            self._last_captured_at = utc_now_iso()
            self._consecutive_failures = 0
            self.last_signal = "live"
            self.last_error = None
            frame = CapturedFrame(
                seq=self._seq,
                source="usb",
                source_label=self.label,
                captured_at=self._last_captured_at,
                jpeg=raw,
                digest=digest,
                signal="live",
            )
            self._seq += 1
            return frame

        # Mismo JPEG exacto que el cuadro anterior: verificar señal de estado y frescura.
        elapsed = 0.0 if self._last_change_mono is None else (now_mono - self._last_change_mono)
        status_hint = self._check_liveview_status()
        if status_hint in ("liveview_off", "disconnected"):
            self._consecutive_failures += 1
            self.last_signal = status_hint
            self.last_error = "Live View detenido o cámara desconectada (último JPEG repetido)"
            return None
        if status_hint == "live":
            # La cámara confirma Live View activo aunque la escena sea idéntica:
            # conservamos frescura verificada solo mientras no supere stale_after.
            if elapsed < self.stale_after:
                self._consecutive_failures = 0
                self.last_signal = "still"
                self.last_error = None
                frame = CapturedFrame(
                    seq=self._seq,
                    source="usb",
                    source_label=self.label,
                    captured_at=utc_now_iso(),
                    jpeg=raw,
                    digest=digest,
                    signal="still",
                )
                self._seq += 1
                return frame

        # Sin confirmación de frescura y bytes idénticos: no fechar como cuadro nuevo.
        self._consecutive_failures += 1
        self.last_signal = "stale"
        self.last_error = (
            f"Cuadro repetido durante {elapsed:.1f} s sin señal nueva; se evita publicar JPEG congelado"
        )
        return None


def _encode_jpeg(frame_bgr, max_bytes: int, max_width: int = 1280) -> bytes:
    """Codifica un cuadro BGR de OpenCV a JPEG dentro del límite de bytes del contrato."""
    import cv2

    height, width = frame_bgr.shape[:2]
    if width > max_width:
        scale = max_width / float(width)
        frame_bgr = cv2.resize(
            frame_bgr, (max_width, int(round(height * scale))), interpolation=cv2.INTER_AREA
        )
    for quality in (82, 70, 58, 45):
        ok, buf = cv2.imencode(".jpg", frame_bgr, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
        if ok and len(buf) <= max_bytes:
            return buf.tobytes()
    raise CaptureError(f"El cuadro no cabe en {max_bytes} bytes ni con calidad mínima")


class OpenCVSource:
    """Webcam USB/integrada (índice 0, 1...) o cámara IP por RTSP/HTTP, vía OpenCV.

    La URL de una cámara IP puede llevar usuario y contraseña: nunca se imprime ni
    se publica; la etiqueta visible es `label`. Si la cámara deja de entregar
    cuadros se reabre con espera exponencial acotada.
    """

    def __init__(
        self,
        device: int | str,
        *,
        source: str = "webcam",
        label: str | None = None,
        max_bytes: int = MAX_JPEG_BYTES,
        max_width: int = 1280,
        min_backoff: float = 0.5,
        max_backoff: float = 10.0,
        opener=None,
    ) -> None:
        if source not in ("webcam", "rtsp"):
            raise CaptureError("Fuente OpenCV inválida")
        self.device = device
        self.source = source
        self.label = label or ("Webcam" if source == "webcam" else "Cámara IP")
        self.max_bytes = max_bytes
        self.max_width = max_width
        self.min_backoff = min_backoff
        self.max_backoff = max_backoff
        self._opener = opener
        self._capture = None
        self._seq = 0
        self._consecutive_failures = 0
        self.last_signal = "initializing"
        self.last_error: str | None = None

    @property
    def next_retry_delay(self) -> float:
        if self._consecutive_failures <= 0:
            return 0.0
        return min(self.max_backoff, self.min_backoff * (2 ** (self._consecutive_failures - 1)))

    def _open(self):
        if self._opener is not None:
            return self._opener(self.device)
        import cv2

        capture = cv2.VideoCapture(self.device)
        if self.source == "rtsp":
            capture.set(cv2.CAP_PROP_BUFFERSIZE, 1)  # siempre el cuadro más reciente
        return capture

    def _fail(self, signal: str, message: str) -> None:
        self._consecutive_failures += 1
        self.last_signal = signal
        self.last_error = message
        if self._capture is not None:
            try:
                self._capture.release()
            finally:
                self._capture = None

    def next_frame(self) -> CapturedFrame | None:
        if self._capture is None:
            self._capture = self._open()
            if not self._capture.isOpened():
                self._fail("disconnected", f"No se pudo abrir la cámara ({self.label})")
                return None
        ok, image = self._capture.read()
        if not ok or image is None:
            self._fail("disconnected", f"La cámara no entregó cuadro ({self.label})")
            return None
        try:
            jpeg = _encode_jpeg(image, self.max_bytes, self.max_width)
        except CaptureError as err:
            self._fail("disconnected", str(err))
            return None
        self._consecutive_failures = 0
        self.last_signal = "live"
        self.last_error = None
        frame = CapturedFrame(
            seq=self._seq,
            source=self.source,
            source_label=self.label,
            captured_at=utc_now_iso(),
            jpeg=jpeg,
            digest=hashlib.sha256(jpeg).hexdigest(),
            signal="live",
        )
        self._seq += 1
        return frame

    def close(self) -> None:
        if self._capture is not None:
            self._capture.release()
            self._capture = None
