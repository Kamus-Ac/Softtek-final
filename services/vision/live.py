"""Productor único de Visión en vivo → FastAPI + SAM 2.1 opcional + grabación local opcional.

Contrato acordado (SOL-01 / VIVO-02):
  POST /api/restaurants/{rid}/vision/live
  Authorization: Bearer <token de dispositivo>
  JSON:
    source: "sample" | "usb"
    capturedAt: ISO 8601 UTC
    jpeg: base64 JPEG (<= 700000 bytes)
    annotatedJpeg?: base64 JPEG (<= 700000 bytes, SOLO cuando analysisStatus == "ready")
    frameSeq?: int >= 0 (monótono)
    analysisStatus?: "disabled" | "pending" | "ready" | "degraded"
    sourceLabel?: str (1..80)
"""

import argparse
import base64
import json
import os
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, build_opener

from bridge import BridgeError, NoRedirect, api_url
from capture import (
    DEFAULT_DIGICAM_URL,
    DEFAULT_SAMPLE_DIR,
    MAX_JPEG_BYTES,
    CapturedFrame,
    CaptureError,
    DigiCamControlSource,
    OpenCVSource,
    SampleFrameSource,
    validate_jpeg,
)
from recorder import (
    DEFAULT_CLIPS_DIR,
    DEFAULT_MAX_BYTES,
    DEFAULT_MAX_DURATION_SEC,
    ClipRecorder,
    RecorderError,
)

MAX_BODY_BYTES = 1_870_000
MIN_POST_INTERVAL_SEC = 0.205  # >= 200 ms según contrato (máx 5 POST/s)


class AuthFatalError(BridgeError):
    """Error definitivo de autenticación/autorización (401/403): detener productor."""


@dataclass
class PublishResult:
    ok: bool
    status_code: int
    retryable: bool = False
    conflict: bool = False
    message: str = ""


def build_live_payload(
    frame: CapturedFrame,
    *,
    analysis_status: str = "disabled",
    annotated_jpeg: bytes | None = None,
) -> dict:
    if analysis_status not in ("disabled", "pending", "ready", "degraded"):
        raise ValueError(f"analysisStatus inválido: {analysis_status}")
    if len(frame.jpeg) > MAX_JPEG_BYTES:
        raise ValueError(f"JPEG original excede {MAX_JPEG_BYTES} bytes")
    if analysis_status == "ready":
        if not annotated_jpeg or len(annotated_jpeg) > MAX_JPEG_BYTES:
            raise ValueError("analysisStatus='ready' exige annotatedJpeg <= 700000 bytes del mismo cuadro")
    else:
        annotated_jpeg = None

    payload: dict = {
        "source": frame.source,
        "capturedAt": frame.captured_at,
        "jpeg": base64.b64encode(frame.jpeg).decode("ascii"),
        "frameSeq": frame.seq,
        "analysisStatus": analysis_status,
        "sourceLabel": frame.source_label[:80],
    }
    if annotated_jpeg is not None:
        payload["annotatedJpeg"] = base64.b64encode(annotated_jpeg).decode("ascii")

    encoded_size = len(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    if encoded_size > MAX_BODY_BYTES:
        raise ValueError(f"El cuerpo JSON ({encoded_size} B) excede el límite de {MAX_BODY_BYTES} B")
    return payload


class LivePublisher:
    """Cliente HTTP del dispositivo para publicar cuadros en /vision/live con límites y backoff."""

    def __init__(
        self,
        api: str,
        token: str,
        restaurant_id: str,
        *,
        timeout: float = 4.0,
        min_backoff: float = 0.25,
        max_backoff: float = 5.0,
    ) -> None:
        self.api = api_url(api)
        if not token or not token.strip() or "\n" in token or "\r" in token:
            raise ValueError("Falta una credencial válida de dispositivo en la variable de entorno")
        self.token = token.strip()
        self.restaurant_id = restaurant_id
        self.path = "/api/restaurants/" + quote(restaurant_id, safe="") + "/vision/live"
        self.timeout = timeout
        self.min_backoff = min_backoff
        self.max_backoff = max_backoff
        self.opener = build_opener(NoRedirect())
        self._failures = 0

    @property
    def retry_delay(self) -> float:
        if self._failures <= 0:
            return 0.0
        return min(self.max_backoff, self.min_backoff * (2 ** (self._failures - 1)))

    def publish(
        self,
        frame: CapturedFrame,
        *,
        analysis_status: str = "disabled",
        annotated_jpeg: bytes | None = None,
    ) -> PublishResult:
        body = build_live_payload(frame, analysis_status=analysis_status, annotated_jpeg=annotated_jpeg)
        data = json.dumps(body, separators=(",", ":"), allow_nan=False).encode("utf-8")
        req = Request(
            self.api + self.path,
            data=data,
            method="POST",
            headers={
                "Authorization": "Bearer " + self.token,
                "Content-Type": "application/json",
            },
        )
        try:
            with self.opener.open(req, timeout=self.timeout) as resp:
                resp.read(4096)
            self._failures = 0
            return PublishResult(ok=True, status_code=200)
        except HTTPError as err:
            if err.code in (401, 403):
                raise AuthFatalError(
                    f"Acceso denegado por FastAPI (HTTP {err.code}); token revocado o restaurante incorrecto"
                ) from None
            if err.code == 409:
                self._failures = 0
                return PublishResult(
                    ok=False,
                    status_code=409,
                    conflict=True,
                    message="Conflicto de señal (otro dispositivo activo o cuadro fuera de orden/vencido)",
                )
            if err.code in (429, 500, 502, 503, 504):
                self._failures += 1
                return PublishResult(
                    ok=False,
                    status_code=err.code,
                    retryable=True,
                    message=f"FastAPI temporalmente ocupado (HTTP {err.code})",
                )
            return PublishResult(
                ok=False,
                status_code=err.code,
                retryable=False,
                message=f"Cuadro rechazado por FastAPI (HTTP {err.code})",
            )
        except (URLError, TimeoutError, ConnectionError, OSError):
            self._failures += 1
            return PublishResult(
                ok=False,
                status_code=0,
                retryable=True,
                message="Sin conexión con FastAPI",
            )


class _AsyncSamWorker:
    """Cola acotada de 1 ventana para ejecutar SAM sin bloquear la captura ni la publicación."""

    def __init__(self, sam_engine) -> None:
        self.engine = sam_engine
        self._lock = threading.Lock()
        self._pending: list[CapturedFrame] = []
        self._busy = False
        self._stop = False
        self._event = threading.Event()
        self.last_status = "pending"
        self.last_ready_count = 0
        self.dropped_windows = 0
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def submit_if_idle(self, frame: CapturedFrame) -> None:
        with self._lock:
            if self._busy:
                return
            self._pending.append(frame)
            if len(self._pending) >= self.engine.window_frames:
                self._busy = True
                self._event.set()

    def _run(self) -> None:
        while True:
            self._event.wait(timeout=0.1)
            with self._lock:
                if self._stop and not self._busy:
                    return
                if not self._busy:
                    self._event.clear()
                    continue
                batch = list(self._pending)
                self._pending.clear()
                self._event.clear()
            results = self.engine.process_window(batch)
            with self._lock:
                if any(r.analysis_status == "degraded" for r in results):
                    self.last_status = "degraded"
                elif any(r.analysis_status == "ready" for r in results):
                    self.last_ready_count += sum(1 for r in results if r.analysis_status == "ready")
                    # Los cuadros de la ventana procesada en segundo plano no se reenvían si ya envejecieron
                    self.last_status = "pending"
                self._busy = False

    def close(self) -> None:
        with self._lock:
            self._stop = True
            self._event.set()
        self._thread.join(timeout=0.2)


def run_live_session(
    source,
    publisher: LivePublisher | None,
    *,
    fps: float = 4.0,
    max_frames: int | None = None,
    sam_engine=None,
    recorder: ClipRecorder | None = None,
    annotated_dir: Path | None = None,
    save_annotated_dir: Path | None = None,
    sleep=time.sleep,
    clock=time.monotonic,
    occupancy=None,
    segments=None,
) -> dict:
    """Bucle único de captura que alimenta publicación en vivo, SAM por ventanas y grabación local.

    - Con `publisher` + `sam_engine` (modo en vivo hacia FastAPI): el bucle principal nunca bloquea
      la captura; envía el cuadro original fresco inmediatamente (`pending` o `degraded`) mientras
      SAM procesa en un hilo acotado de 1 ventana, evitando cuadros vencidos (409 por TTL 5 s).
    - Sin `publisher` (prueba/benchmark local offline): procesa cada ventana sincrónicamente para
      medir inferencia real sobre todos los cuadros capturados.
    """
    interval = max(MIN_POST_INTERVAL_SEC, 1.0 / fps) if publisher else (1.0 / fps)
    stats = {
        "captured": 0,
        "published": 0,
        "sam_ready": 0,
        "annotated_published": 0,
        "degraded": 0,
        "conflicts": 0,
        "capture_misses": 0,
        "publish_errors": 0,
        "clip": None,
    }
    window_buf: list[CapturedFrame] = []
    async_sam = _AsyncSamWorker(sam_engine) if (sam_engine is not None and publisher is not None) else None
    t_start = clock()

    def _record_frame(frame: CapturedFrame) -> None:
        if recorder and recorder.active:
            if not recorder.add_frame(frame.jpeg):
                if recorder.frame_count > 0:
                    summary = recorder.stop()
                    stats["clip"] = {
                        "path": str(summary.path),
                        "frames": summary.frame_count,
                        "size_bytes": summary.size_bytes,
                        "stop_reason": summary.stop_reason,
                        "verified_playable": summary.verified_playable,
                    }

    def _emit(frame: CapturedFrame, status: str, annotated: bytes | None) -> None:
        if status == "ready" and annotated is not None:
            stats["sam_ready"] += 1
            if save_annotated_dir is not None:
                save_annotated_dir.mkdir(parents=True, exist_ok=True)
                idx = frame.file_index if frame.file_index is not None else frame.seq
                (save_annotated_dir / f"{idx:05d}.jpg").write_bytes(annotated)
        if not publisher:
            return
        res = publisher.publish(frame, analysis_status=status, annotated_jpeg=annotated)
        if res.ok:
            stats["published"] += 1
            if status == "ready" and annotated is not None:
                stats["annotated_published"] += 1
        elif res.conflict:
            stats["conflicts"] += 1
        else:
            stats["publish_errors"] += 1
            if res.retryable and publisher.retry_delay > 0:
                sleep(publisher.retry_delay)

    def _flush_sam_window() -> None:
        if not window_buf or sam_engine is None:
            return
        batch = list(window_buf)
        window_buf.clear()
        results = sam_engine.process_window(batch)
        by_seq = {r.frame_seq: r for r in results}
        for item in batch:
            res = by_seq.get(item.seq)
            if res and res.analysis_status == "ready" and res.annotated_jpeg is not None:
                # Verificar asociación exacta de cuadro y máscara antes de publicar
                if res.frame_seq == item.seq and res.captured_at == item.captured_at:
                    _emit(item, "ready", res.annotated_jpeg)
                    continue
            stats["degraded"] += 1
            _emit(item, "degraded", None)

    try:
        while max_frames is None or stats["captured"] < max_frames:
            tick = clock()
            frame = source.next_frame()
            if frame is None:
                if isinstance(source, SampleFrameSource) and not source.loop:
                    break
                stats["capture_misses"] += 1
                delay = getattr(source, "next_retry_delay", interval)
                sleep(max(0.05, delay))
                continue

            stats["captured"] += 1
            _record_frame(frame)
            if occupancy is not None:
                occupancy.submit(frame)
            if segments is not None:
                segments.add(frame)
            if async_sam is not None:
                async_sam.submit_if_idle(frame)
                status = async_sam.last_status
                if status == "degraded":
                    stats["degraded"] += 1
                _emit(frame, status, None)
            elif sam_engine is not None:
                window_buf.append(frame)
                if len(window_buf) >= sam_engine.window_frames:
                    _flush_sam_window()
            elif annotated_dir is not None and frame.file_index is not None:
                candidate = annotated_dir / f"{frame.file_index:05d}.jpg"
                if candidate.is_file():
                    annotated_bytes = candidate.read_bytes()
                    validate_jpeg(annotated_bytes, MAX_JPEG_BYTES)
                    _emit(frame, "ready", annotated_bytes)
                else:
                    _emit(frame, "pending", None)
            else:
                _emit(frame, "disabled", None)

            remaining = interval - (clock() - tick)
            if remaining > 0 and (max_frames is None or stats["captured"] < max_frames):
                sleep(remaining)
        if async_sam is None:
            _flush_sam_window()
    except KeyboardInterrupt:
        if async_sam is None:
            _flush_sam_window()
    finally:
        if segments is not None:
            segments.close()
            stats["grabacion"] = dict(segments.stats)
        if occupancy is not None:
            occupancy.close()
            stats["mesas"] = {**occupancy.stats, "estado": occupancy.last_snapshot}
        if async_sam is not None:
            async_sam.close()
            stats["sam_ready"] += async_sam.last_ready_count
        if recorder and recorder.active:
            summary = recorder.stop("session_end")
            stats["clip"] = {
                "path": str(summary.path),
                "frames": summary.frame_count,
                "size_bytes": summary.size_bytes,
                "stop_reason": summary.stop_reason,
                "verified_playable": summary.verified_playable,
            }

    elapsed = max(0.001, clock() - t_start)
    stats["elapsed_sec"] = round(elapsed, 3)
    stats["effective_capture_fps"] = round(stats["captured"] / elapsed, 3)
    if sam_engine is not None:
        stats["sam_avg_fps"] = sam_engine.avg_inference_fps
        stats["sam_avg_latency_ms"] = sam_engine.avg_latency_ms
    return stats


def _build_occupancy(args, source):
    """Prepara el análisis de mesas con las dimensiones reales de la cámara."""
    from types import SimpleNamespace

    from bridge import DEFAULT_OUTBOX, BetaClient
    from detectores import decode_rgb
    from mesas_vivo import DEFAULT_SETTINGS, build_worker

    frame = None
    for _ in range(20):
        frame = source.next_frame()
        if frame is not None:
            break
        time.sleep(max(0.25, getattr(source, "next_retry_delay", 0.25)))
    if frame is None:
        raise CaptureError("No llegó ningún cuadro de la cámara para calibrar las mesas")
    height, width = decode_rgb(frame.jpeg).shape[:2]
    client = BetaClient(args.api, os.environ.get(args.token_env, ""), args.restaurant)
    options = SimpleNamespace(
        detectron_pesos=args.detectron_pesos,
        keypoints_pesos=args.keypoints_pesos,
        personas=args.personas,
        rtmo_pesos=args.rtmo_pesos,
        sam_pesos=args.mesas_sam_pesos,
        dispositivo=args.sam_device,
        mesas_config=args.mesas_config or DEFAULT_SETTINGS,
        mesas_cada=args.mesas_cada,
        outbox=args.outbox or DEFAULT_OUTBOX,
    )
    worker = build_worker(options, client, width=width, height=height)
    print(
        f"Mesas: {len(worker.analyzer.zones)} zonas de Gestión,"
        f" {'en pausa' if worker.paused else 'análisis activo'},"
        f" análisis cada {args.mesas_cada:.0f} s, analysis_id={worker.analysis_id}",
        file=sys.stderr,
    )
    return worker


def main() -> None:
    parser = argparse.ArgumentParser(description="Productor único de Visión en vivo para Softtek.")
    parser.add_argument(
        "--source",
        choices=["sample", "usb", "webcam", "rtsp"],
        default="sample",
        help="sample (fotos de prueba), usb (Nikon/digiCamControl), webcam o rtsp (cámara IP)",
    )
    parser.add_argument(
        "--camara", type=int, default=0, help="Índice de webcam para --source webcam (0, 1...)"
    )
    parser.add_argument(
        "--rtsp-env",
        default="CAMARA_RTSP",
        help="Variable de entorno con la URL rtsp:// de la cámara IP (puede llevar usuario y contraseña)",
    )
    parser.add_argument("--etiqueta", help="Nombre visible de la cámara en Gestión")
    parser.add_argument(
        "--grabar",
        action="store_true",
        help="Grabación continua en bloques MP4 que se suben a la API (consultables en Gestión)",
    )
    parser.add_argument("--grabar-bloque", type=float, default=60.0, help="Segundos por bloque de grabación")
    parser.add_argument(
        "--grabar-local", action="store_true", help="Conservar en la laptop una copia de los bloques subidos"
    )
    parser.add_argument(
        "--frames", type=Path, default=DEFAULT_SAMPLE_DIR, help="Carpeta JPEG para source=sample"
    )
    parser.add_argument("--no-loop", action="store_true", help="Recorrer simulacion.1 una sola vez")
    parser.add_argument("--digicam-url", default=DEFAULT_DIGICAM_URL, help="URL local de digiCamControl")
    parser.add_argument("--digicam-status-url", help="URL local opcional de estado de Live View")
    parser.add_argument("--stale-after", type=float, default=4.0, help="Segundos máximos para JPEG idéntico")
    parser.add_argument("--fps", type=float, default=4.0, help="Cadencia de captura/publicación (sugerido 4)")
    parser.add_argument("--max-frames", type=int, help="Detener tras N cuadros (útil para pruebas)")
    parser.add_argument("--api", help="Origen FastAPI (ej. http://127.0.0.1:3150); omitir para prueba local")
    parser.add_argument("--restaurant", default="demo")
    parser.add_argument("--token-env", default="BETA_VISION_TOKEN")
    parser.add_argument(
        "--sam-pesos", type=Path, help="Ruta a sam2.1_hiera_tiny.pt para activar inferencia real"
    )
    parser.add_argument("--sam-seeds", type=Path, help="JSON de semillas de mesas y personas (o demo.json)")
    parser.add_argument("--sam-window", type=int, default=8, help="Cuadros por ventana de SAM 2.1")
    parser.add_argument("--sam-device", default="cpu", help="Dispositivo SAM (cpu o cuda)")
    parser.add_argument(
        "--annotated-dir",
        type=Path,
        help="Carpeta con JPEG anotados precalculados por SAM 2.1 (solo source=sample)",
    )
    parser.add_argument(
        "--save-annotated-dir",
        type=Path,
        help="Guardar los JPEG anotados generados por SAM 2.1 (fuera de Git)",
    )
    parser.add_argument(
        "--mesas",
        action="store_true",
        help="Detectar personas y mesas (Detectron2 + SAM 2.1) y alertar mesas desatendidas",
    )
    parser.add_argument("--mesas-cada", type=float, default=30.0, help="Segundos entre análisis de mesas")
    parser.add_argument("--detectron-pesos", help="Pesos Mask R-CNN (ruta local o URL del model zoo)")
    parser.add_argument("--mesas-sam-pesos", type=Path, help="sam2.1_hiera_tiny.pt para afinar máscaras")
    parser.add_argument("--keypoints-pesos", help="Pesos Keypoint R-CNN para la postura (sentado/de pie)")
    parser.add_argument(
        "--personas",
        choices=["auto", "rtmo", "pose", "caja"],
        default="auto",
        help="Modelo de personas y postura: rtmo (OpenCV DNN), pose (Keypoint R-CNN), caja; auto elige rtmo si hay --rtmo-pesos",
    )
    parser.add_argument("--rtmo-pesos", type=Path, help="end2end.onnx de RTMO-s para --personas rtmo")
    parser.add_argument("--mesas-config", type=Path, help="JSON de ajustes de mesas (uniforme, histéresis)")
    parser.add_argument("--outbox", type=Path, help="Cola persistente de eventos (por defecto data/)")
    parser.add_argument("--record", action="store_true", help="Activar grabación local explícita sin audio")
    parser.add_argument("--record-dir", type=Path, default=DEFAULT_CLIPS_DIR)
    parser.add_argument("--record-name", help="Nombre .mp4 explícito del clip")
    parser.add_argument("--record-max-sec", type=float, default=DEFAULT_MAX_DURATION_SEC)
    parser.add_argument("--record-max-mb", type=float, default=DEFAULT_MAX_BYTES / (1024 * 1024))
    args = parser.parse_args()

    try:
        if args.annotated_dir and args.source != "sample":
            raise ValueError("--annotated-dir solo se admite con --source sample")
        if args.annotated_dir and not args.annotated_dir.is_dir():
            raise ValueError(f"No existe la carpeta de máscaras: {args.annotated_dir}")
        if args.source == "sample":
            label = "simulacion.1 (prueba + máscaras SAM)" if args.annotated_dir else "simulacion.1 (prueba)"
            source = SampleFrameSource(args.frames, fps=args.fps, loop=not args.no_loop, label=label)
        elif args.source == "webcam":
            source = OpenCVSource(
                args.camara, source="webcam", label=args.etiqueta or f"Webcam {args.camara}"
            )
        elif args.source == "rtsp":
            url = os.environ.get(args.rtsp_env, "").strip()
            if not url.lower().startswith(("rtsp://", "rtsps://", "http://", "https://")):
                raise ValueError(f"Pon la URL rtsp:// de la cámara en la variable {args.rtsp_env}")
            source = OpenCVSource(url, source="rtsp", label=args.etiqueta or "Cámara IP")
        else:
            source = DigiCamControlSource(
                args.digicam_url,
                status_url=args.digicam_status_url,
                stale_after=args.stale_after,
            )

        publisher = None
        if args.api:
            publisher = LivePublisher(args.api, os.environ.get(args.token_env, ""), args.restaurant)

        sam_engine = None
        if args.sam_pesos or args.sam_seeds:
            if not (args.sam_pesos and args.sam_seeds):
                raise ValueError("Para activar SAM indica tanto --sam-pesos como --sam-seeds")
            from live_sam import WindowedSamEngine

            sam_engine = WindowedSamEngine(
                args.sam_pesos,
                args.sam_seeds,
                window_frames=args.sam_window,
                device=args.sam_device,
            )

        occupancy = None
        if args.mesas:
            if not args.api:
                raise ValueError("--mesas necesita --api: las zonas y el umbral vienen de Gestión")
            if args.sam_pesos or args.sam_seeds or args.annotated_dir:
                raise ValueError("--mesas no se combina con --sam-seeds ni --annotated-dir")
            occupancy = _build_occupancy(args, source)

        segments = None
        if args.grabar:
            if not args.api:
                raise ValueError("--grabar necesita --api: los bloques se consultan desde Gestión")
            from grabacion import RecordingError, build_from_env, ffmpeg_executable

            try:
                ffmpeg_executable()  # falla al arrancar, no al primer bloque
            except RecordingError as error:
                raise ValueError(str(error)) from None
            segments = build_from_env(
                args.api,
                args.restaurant,
                args.token_env,
                segment_sec=args.grabar_bloque,
                keep_local=args.grabar_local,
            )

        recorder = None
        if args.record:
            recorder = ClipRecorder(
                args.record_dir,
                fps=args.fps,
                max_duration_sec=args.record_max_sec,
                max_bytes=int(args.record_max_mb * 1024 * 1024),
            )
            recorder.start(args.record_name)

        summary = run_live_session(
            source,
            publisher,
            fps=args.fps,
            max_frames=args.max_frames,
            sam_engine=sam_engine,
            recorder=recorder,
            annotated_dir=args.annotated_dir,
            save_annotated_dir=args.save_annotated_dir,
            occupancy=occupancy,
            segments=segments,
        )
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    except (AuthFatalError, BridgeError, CaptureError, RecorderError, ValueError, OSError) as err:
        print(f"Error: {err}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
