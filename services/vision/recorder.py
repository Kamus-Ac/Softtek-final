"""Grabación local de clips de prueba sin audio (apagada por defecto).

Exige inicio y fin explícitos, respeta límites documentados de duración y tamaño,
guarda los archivos fuera de Git (services/vision/data/clips/) y verifica que el
MP4 resultante sea reproducible con FFmpeg/FFprobe.
"""

import shutil
import subprocess
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

DEFAULT_CLIPS_DIR = Path(__file__).resolve().parent / "data" / "clips"
DEFAULT_MAX_DURATION_SEC = 60.0
DEFAULT_MAX_BYTES = 25 * 1024 * 1024  # 25 MB de cuadros acumulados


class RecorderError(Exception):
    """Error de grabación o exportación de clip local."""


@dataclass(frozen=True)
class ClipSummary:
    path: Path
    frame_count: int
    duration_sec: float
    size_bytes: int
    fps: float
    stop_reason: str
    verified_playable: bool


class ClipRecorder:
    """Grabador local opt-in con límites estrictos de duración y tamaño."""

    def __init__(
        self,
        output_dir: Path = DEFAULT_CLIPS_DIR,
        *,
        fps: float = 4.0,
        max_duration_sec: float = DEFAULT_MAX_DURATION_SEC,
        max_bytes: int = DEFAULT_MAX_BYTES,
        clock=time.monotonic,
    ) -> None:
        if fps <= 0 or max_duration_sec <= 0 or max_bytes <= 0:
            raise RecorderError("fps, max_duration_sec y max_bytes deben ser positivos")
        self.output_dir = Path(output_dir)
        self.fps = fps
        self.max_duration_sec = max_duration_sec
        self.max_bytes = max_bytes
        self._clock = clock
        self._active = False
        self._temp_dir: TemporaryDirectory | None = None
        self._started_mono: float | None = None
        self._output_path: Path | None = None
        self._frame_count = 0
        self._buffered_bytes = 0
        self._stop_reason = "manual"

    @property
    def active(self) -> bool:
        return self._active

    @property
    def frame_count(self) -> int:
        return self._frame_count

    def start(self, filename: str | None = None) -> Path:
        if self._active:
            raise RecorderError("Ya hay una grabación activa")
        if not shutil.which("ffmpeg"):
            raise RecorderError("La grabación local requiere FFmpeg disponible en PATH")
        self.output_dir.mkdir(parents=True, exist_ok=True)
        if filename is None:
            stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
            filename = f"clip-prueba-{stamp}.mp4"
        target = self.output_dir / filename
        if target.suffix.lower() != ".mp4":
            raise RecorderError("El archivo de salida debe terminar en .mp4")
        if target.exists():
            raise RecorderError(f"El clip ya existe y no se sobrescribe: {target}")
        self._temp_dir = TemporaryDirectory(dir=self.output_dir)
        self._output_path = target
        self._started_mono = self._clock()
        self._frame_count = 0
        self._buffered_bytes = 0
        self._stop_reason = "manual"
        self._active = True
        return target

    def add_frame(self, jpeg_bytes: bytes) -> bool:
        """Agrega un cuadro JPEG. Devuelve False si alcanzó un límite y detuvo la captura."""
        if not self._active or self._temp_dir is None or self._started_mono is None:
            return False
        elapsed = self._clock() - self._started_mono
        if elapsed >= self.max_duration_sec:
            self._stop_reason = "max_duration"
            return False
        if self._buffered_bytes + len(jpeg_bytes) > self.max_bytes:
            self._stop_reason = "max_bytes"
            return False
        frame_path = Path(self._temp_dir.name) / f"{self._frame_count:08d}.jpg"
        frame_path.write_bytes(jpeg_bytes)
        self._frame_count += 1
        self._buffered_bytes += len(jpeg_bytes)
        return True

    def stop(self, reason: str | None = None) -> ClipSummary:
        if not self._active or self._temp_dir is None or self._output_path is None:
            raise RecorderError("No hay una grabación activa para detener")
        stop_reason = reason or self._stop_reason
        temp_path = Path(self._temp_dir.name)
        target = self._output_path
        count = self._frame_count
        elapsed = max(0.0, self._clock() - (self._started_mono or 0.0))
        try:
            if count == 0:
                raise RecorderError("No se capturó ningún cuadro durante la grabación")
            temp_mp4 = temp_path / "clip.mp4"
            subprocess.run(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-framerate",
                    str(self.fps),
                    "-i",
                    str(temp_path / "%08d.jpg"),
                    "-an",
                    "-vf",
                    "pad=ceil(iw/2)*2:ceil(ih/2)*2",
                    "-c:v",
                    "libx264",
                    "-pix_fmt",
                    "yuv420p",
                    "-movflags",
                    "+faststart",
                    str(temp_mp4),
                ],
                check=True,
            )
            target.hardlink_to(temp_mp4)
            playable = verify_mp4_playable(target)
            return ClipSummary(
                path=target,
                frame_count=count,
                duration_sec=round(count / self.fps if elapsed == 0 else elapsed, 3),
                size_bytes=target.stat().st_size,
                fps=self.fps,
                stop_reason=stop_reason,
                verified_playable=playable,
            )
        finally:
            self._active = False
            self._temp_dir.cleanup()
            self._temp_dir = None
            self._output_path = None
            self._started_mono = None


def verify_mp4_playable(path: Path) -> bool:
    """Verifica que el MP4 tenga al menos un stream de video decodificable sin audio."""
    if not path.is_file() or path.stat().st_size == 0:
        return False
    ffprobe = shutil.which("ffprobe")
    if ffprobe:
        proc = subprocess.run(
            [
                ffprobe,
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=codec_type,nb_frames",
                "-of",
                "default=noprint_wrappers=1",
                str(path),
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        return proc.returncode == 0 and "codec_type=video" in proc.stdout
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        proc = subprocess.run(
            [ffmpeg, "-v", "error", "-i", str(path), "-f", "null", "-"],
            capture_output=True,
            check=False,
        )
        return proc.returncode == 0
    return False
