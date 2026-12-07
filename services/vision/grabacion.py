"""Grabación continua tipo cámara de seguridad: bloques MP4 subidos a la API.

- Junta los JPEG que ya captura `live.py` en bloques de `segment_sec` (60 s).
- Al cerrar un bloque lo codifica a MP4 H.264 sin audio (reproducible en el
  navegador) en un hilo aparte, sin frenar la captura.
- Lo deja en una cola local (`data/grabaciones/pendientes`) y lo sube a
  `POST /vision/recordings`. Si la API no responde, reintenta en el siguiente
  bloque; nunca borra un bloque que no se confirmó.

FFmpeg: se usa el de PATH o, si no hay, el que trae `imageio-ffmpeg`
(`pip install imageio-ffmpeg`), útil en Windows.
"""

import json
import os
import shutil
import subprocess
import sys
import threading
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, build_opener

from bridge import NoRedirect, api_url

DEFAULT_QUEUE_DIR = Path(__file__).resolve().parent / "data" / "grabaciones" / "pendientes"
MAX_SEGMENT_BYTES = 50 * 1024 * 1024


class RecordingError(Exception):
    def __init__(self, message: str, *, retryable: bool = True) -> None:
        super().__init__(message)
        self.retryable = retryable


def ffmpeg_executable() -> str:
    found = shutil.which("ffmpeg")
    if found:
        return found
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        raise RecordingError("La grabación necesita FFmpeg en PATH o `pip install imageio-ffmpeg`") from None


def _parse(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)


def _stamp(value: str) -> str:
    return _parse(value).strftime("%Y%m%dT%H%M%S.%fZ")


def encode_segment(frames: list[bytes], fps: float, output: Path, ffmpeg: str | None = None) -> None:
    with TemporaryDirectory(prefix="segmento_") as tmp:
        folder = Path(tmp)
        for index, jpeg in enumerate(frames):
            (folder / f"{index:08d}.jpg").write_bytes(jpeg)
        partial = output.with_suffix(".part.mp4")
        subprocess.run(
            [
                ffmpeg or ffmpeg_executable(),
                "-v",
                "error",
                "-y",
                "-framerate",
                f"{fps:.3f}",
                "-i",
                str(folder / "%08d.jpg"),
                "-an",
                "-vf",
                "pad=ceil(iw/2)*2:ceil(ih/2)*2",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                str(partial),
            ],
            check=True,
            capture_output=True,
        )
        partial.replace(output)


class RecordingUploader:
    """Sube un MP4 con el token del dispositivo; nunca incluye el token en mensajes."""

    def __init__(self, api: str, token: str, restaurant_id: str, *, timeout: float = 60.0) -> None:
        self.api = api_url(api)
        if not token or not token.strip() or "\n" in token or "\r" in token:
            raise ValueError("Falta una credencial válida de dispositivo")
        self.token = token.strip()
        self.path = "/api/restaurants/" + quote(restaurant_id, safe="") + "/vision/recordings"
        self.timeout = timeout
        self.opener = build_opener(NoRedirect())

    def upload(self, mp4: Path, meta: dict) -> dict:
        query = urlencode(
            {"startedAt": meta["startedAt"], "endedAt": meta["endedAt"], "frames": meta["frames"]}
        )
        request = Request(
            self.api + self.path + "?" + query,
            data=mp4.read_bytes(),
            method="POST",
            headers={"Authorization": "Bearer " + self.token, "Content-Type": "video/mp4"},
        )
        try:
            with self.opener.open(request, timeout=self.timeout) as response:
                return json.loads(response.read(65536))
        except HTTPError as error:
            raise RecordingError(
                f"La API rechazó la grabación (HTTP {error.code})",
                retryable=error.code in (401, 403, 408, 429, 500, 502, 503, 504),
            ) from None
        except (URLError, TimeoutError, ConnectionError, OSError):
            raise RecordingError("No se pudo conectar con la API para subir la grabación") from None


class SegmentRecorder:
    """Graba en bloques continuos y los sube en segundo plano."""

    def __init__(
        self,
        uploader: RecordingUploader | None,
        *,
        segment_sec: float = 60.0,
        queue_dir: Path = DEFAULT_QUEUE_DIR,
        keep_local: bool = False,
        encoder=encode_segment,
        log=None,
    ) -> None:
        if not 10 <= segment_sec <= 600:
            raise ValueError("El bloque de grabación debe durar entre 10 y 600 s")
        self.uploader = uploader
        self.segment_sec = segment_sec
        self.queue_dir = Path(queue_dir)
        self.queue_dir.mkdir(parents=True, exist_ok=True)
        self.keep_local = keep_local
        self.encoder = encoder
        self.log = log or (lambda message: print(message, file=sys.stderr))
        self.stats = {"segments": 0, "uploaded": 0, "pending": 0, "rejected": 0, "errors": 0}
        self._frames: list[bytes] = []
        self._first: str | None = None
        self._last: str | None = None
        self._lock = threading.Lock()
        self._worker: threading.Thread | None = None

    def add(self, frame) -> None:
        if (
            self._first is not None
            and (_parse(frame.captured_at) - _parse(self._first)).total_seconds() >= self.segment_sec
        ):
            self._close_segment()
        if self._first is None:
            self._first = frame.captured_at
        self._frames.append(frame.jpeg)
        self._last = frame.captured_at

    def _close_segment(self, *, block: bool = False) -> None:
        if not self._frames or self._first is None or self._last is None:
            return
        frames, first, last = self._frames, self._first, self._last
        self._frames, self._first, self._last = [], None, None
        if self._worker is not None and self._worker.is_alive():
            self._worker.join()  # un bloque a la vez; codificar 1 min tarda pocos segundos
        self._worker = threading.Thread(target=self._finish, args=(frames, first, last), daemon=True)
        self._worker.start()
        if block:
            self._worker.join()

    def _finish(self, frames: list[bytes], first: str, last: str) -> None:
        duration = max(0.001, (_parse(last) - _parse(first)).total_seconds())
        fps = max(0.5, min(30.0, (len(frames) - 1) / duration if len(frames) > 1 else 1.0))
        name = f"rec-{_stamp(first)}"
        mp4 = self.queue_dir / (name + ".mp4")
        meta = {"startedAt": first, "endedAt": last, "frames": len(frames)}
        try:
            self.encoder(frames, fps, mp4)
            (self.queue_dir / (name + ".json")).write_text(json.dumps(meta), encoding="utf-8")
            self.stats["segments"] += 1
        except Exception as error:
            self.stats["errors"] += 1
            self.log(f"Grabación: no se pudo codificar el bloque {first} ({error})")
            return
        self.flush()

    def flush(self) -> None:
        if self.uploader is None:
            return
        with self._lock:
            pending = sorted(self.queue_dir.glob("rec-*.json"))
            for meta_path in pending:
                mp4 = meta_path.with_suffix(".mp4")
                if not mp4.is_file():
                    continue
                try:
                    self.uploader.upload(mp4, json.loads(meta_path.read_text(encoding="utf-8")))
                except RecordingError as error:
                    self.stats["errors"] += 1
                    if error.retryable:
                        self.log(f"Grabación: {mp4.name} queda en cola para reintentar ({error})")
                    else:
                        self.log(f"Grabación: {mp4.name} rechazado, se aparta como rechazado-* ({error})")
                    if not error.retryable:
                        # Rechazo permanente (formato, tamaño, fecha): apartarlo y seguir.
                        mp4.replace(mp4.with_name("rechazado-" + mp4.name))
                        meta_path.replace(meta_path.with_name("rechazado-" + meta_path.name))
                        continue
                    break
                self.stats["uploaded"] += 1
                if self.keep_local:
                    target = self.queue_dir.parent / "subidas"
                    target.mkdir(parents=True, exist_ok=True)
                    mp4.replace(target / mp4.name)
                    meta_path.replace(target / meta_path.name)
                else:
                    mp4.unlink()
                    meta_path.unlink()
            self.stats["pending"] = len(list(self.queue_dir.glob("rec-*.json")))
            self.stats["rejected"] = len(list(self.queue_dir.glob("rechazado-*.json")))

    def close(self) -> None:
        self._close_segment(block=True)
        if self._worker is not None:
            self._worker.join()


def build_from_env(api: str | None, restaurant: str, token_env: str, **kwargs) -> SegmentRecorder:
    uploader = RecordingUploader(api, os.environ.get(token_env, ""), restaurant) if api else None
    return SegmentRecorder(uploader, **kwargs)
