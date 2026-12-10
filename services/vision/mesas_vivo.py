"""Mesas en vivo: conteo, ocupación y alerta de mesa desatendida.

Flujo por cada análisis (cada `--mesas-cada` segundos, por defecto 30):
  cuadro → RTMO-s en OpenCV DNN o Keypoint R-CNN (personas) → SAM 2.1 opcional (máscaras finas)
  → rol de cada persona (uniforme o postura, `roles.py`)
  → presencia por zona de mesa de Gestión → `ocupacion.RestaurantMonitor`
  → eventos a `/vision/ingest` (cola persistente) + estado a `/vision/tables-state`.

Subcomandos para el equipo con los modelos:
  calibrar  Detecta las mesas de un cuadro y propone (o guarda) sus zonas en Gestión.
  uniforme  Guarda el color del uniforme a partir de una foto con staff.
  probar    Analiza un JPEG y escribe la imagen anotada (sirve para medir tiempos).
"""

import argparse
import base64
import io
import json
import os
import sys
import threading
import time
from pathlib import Path
from uuid import uuid4

from bridge import BetaClient, BridgeError, Outbox
from capture import MAX_JPEG_BYTES, CapturedFrame
from ocupacion import (
    DEFAULT_FREE_AFTER_SEC,
    DEFAULT_OCCUPY_AFTER_SEC,
    PersonObservation,
    RestaurantMonitor,
    TableZone,
    api_event,
    iso_time,
    zones_from_config,
)
from roles import RoleRules, UniformProfile, torso_box, torso_from_keypoints

DEFAULT_SETTINGS = Path(__file__).resolve().parent / "data" / "mesas.json"
STATE_COLORS = {
    "free": (46, 204, 113),
    "occupied": (243, 156, 18),
    "attended": (52, 152, 219),
    "unattended": (231, 76, 60),
}
ROLE_COLORS = {"waiter": (52, 152, 219), "customer": (253, 149, 48)}
REASON_TEXT = {
    "uniform": " (uniforme)",
    "standing_pose": " (de pie)",
    "seated_pose": " (sentado)",
    "uncertain_pose": " (?)",
}
STATE_TEXT = {"free": "libre", "occupied": "ocupada", "attended": "atendida", "unattended": "SIN ATENDER"}


def load_settings(path: Path | None) -> dict:
    if path and Path(path).is_file():
        return json.loads(Path(path).read_text(encoding="utf-8"))
    return {}


def _zone_masks(zones: list[TableZone], width: int, height: int):
    import numpy as np
    from PIL import Image, ImageDraw

    masks = {}
    for zone in zones:
        canvas = Image.new("L", (width, height), 0)
        ImageDraw.Draw(canvas).polygon([tuple(p) for p in zone.polygon], fill=1)
        masks[zone.table_id] = np.asarray(canvas, dtype=bool)
    return masks


def _box_mask(box: list[float], width: int, height: int):
    import numpy as np

    mask = np.zeros((height, width), dtype=bool)
    x1, y1 = max(0, int(box[0])), max(0, int(box[1]))
    x2, y2 = min(width, int(round(box[2]))), min(height, int(round(box[3])))
    mask[y1:y2, x1:x2] = True
    return mask


def torso_color(rgb, box: list[float], mask=None, keypoints=None) -> tuple[float, float, float] | None:
    height, width = rgb.shape[:2]
    region = _box_mask(torso_from_keypoints(keypoints) or torso_box(box), width, height)
    if mask is not None:
        inside = region & mask
        if inside.sum() >= 16:
            region = inside
    if region.sum() < 16:
        return None
    mean = rgb[region].mean(axis=0)
    return float(mean[0]), float(mean[1]), float(mean[2])


class FrameAnalyzer:
    """Convierte detecciones de un cuadro en personas con rol y presencia por zona."""

    def __init__(self, pipeline, zones: list[TableZone], rules: RoleRules) -> None:
        self.pipeline = pipeline
        self.zones = zones
        self.rules = rules
        self._masks_size: tuple[int, int] | None = None
        self._masks: dict = {}

    def analyze(self, rgb) -> tuple[list[PersonObservation], list[dict], list]:
        height, width = rgb.shape[:2]
        if self._masks_size != (width, height):
            self._masks = _zone_masks(self.zones, width, height)
            self._masks_size = (width, height)
        detections = self.pipeline.run(rgb)
        tables = [d for d in detections if d.kind == "table"]
        table_boxes = [d.box for d in tables] or [
            [
                min(p[0] for p in z.polygon),
                min(p[1] for p in z.polygon),
                max(p[0] for p in z.polygon),
                max(p[1] for p in z.polygon),
            ]
            for z in self.zones
        ]
        people: list[PersonObservation] = []
        details: list[dict] = []
        for idx, det in enumerate(d for d in detections if d.kind == "person"):
            mask = det.mask if det.mask is not None else _box_mask(det.box, width, height)
            area = int(mask.sum()) or 1
            overlaps = {tid: float((mask & zmask).sum()) / area for tid, zmask in self._masks.items()}
            role, reason = self.rules.classify(
                det.box,
                table_boxes,
                torso_color(rgb, det.box, det.mask, det.keypoints),
                det.keypoints,
            )
            cx, cy = (det.box[0] + det.box[2]) / 2, (det.box[1] + det.box[3]) / 2
            people.append(PersonObservation(idx, role, (cx, cy), overlaps))
            details.append({"box": det.box, "role": role, "reason": reason, "score": round(det.score, 3)})
        return people, details, tables


def _clock(seconds: float) -> str:
    seconds = int(seconds)
    return f"{seconds // 60:02d}:{seconds % 60:02d}"


def render(
    rgb, zones: list[TableZone], snapshot: dict, people: list[dict], tables: list, max_bytes=MAX_JPEG_BYTES
):
    from PIL import Image, ImageDraw, ImageFont

    image = Image.fromarray(rgb).convert("RGB")
    overlay = Image.new("RGBA", image.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    font = ImageFont.load_default(size=16)
    by_id = {t["tableId"]: t for t in snapshot["tables"]}
    for det in tables:
        if det.mask is not None:
            alpha = Image.fromarray(det.mask.astype("uint8") * 60)
            overlay.paste((255, 255, 255, 255), (0, 0, *image.size), alpha)
    for zone in zones:
        info = by_id.get(zone.table_id, {"state": "free", "secondsSinceService": 0})
        color = STATE_COLORS[info["state"]]
        draw.polygon([tuple(p) for p in zone.polygon], outline=(*color, 255), fill=(*color, 50), width=3)
        text = f"{zone.label}: {STATE_TEXT[info['state']]}"
        if info["state"] != "free":
            text += f" {_clock(info['secondsSinceService'])}"
        x, y = zone.polygon[0]
        draw.rectangle((x, y - 20, x + draw.textlength(text, font=font) + 8, y), fill=(23, 33, 43, 220))
        draw.text((x + 4, y - 19), text, font=font, fill=(*color, 255))
    for person in people:
        color = ROLE_COLORS[person["role"]]
        draw.rectangle(person["box"], outline=(*color, 255), width=2)
        tag = ("staff" if person["role"] == "waiter" else "cliente") + REASON_TEXT.get(
            person.get("reason"), ""
        )
        draw.text((person["box"][0] + 3, person["box"][1] + 2), tag, font=font, fill=(*color, 255))
    counts = snapshot["counts"]
    header = (
        f"Mesas {counts['tables']} | Ocupadas {counts['occupied']} | Libres {counts['free']}"
        f" | Sin atender {counts['unattended']}"
    )
    draw.rectangle((10, 10, 24 + draw.textlength(header, font=font), 36), fill=(23, 33, 43, 230))
    draw.text((18, 14), header, font=font, fill=(232, 245, 238, 255))
    image = Image.alpha_composite(image.convert("RGBA"), overlay).convert("RGB")
    for quality in (80, 65, 50, 40):
        buf = io.BytesIO()
        image.save(buf, format="JPEG", quality=quality, optimize=True)
        if len(buf.getvalue()) <= max_bytes:
            return buf.getvalue()
    return None


class OccupancyWorker:
    """Analiza el cuadro más reciente cada `every` segundos en un hilo aparte.

    Nunca bloquea la captura: si el análisis anterior sigue en curso, el cuadro se
    descarta. Si la API falla, los eventos quedan en la cola persistente.
    """

    def __init__(
        self,
        analyzer: FrameAnalyzer,
        monitor: RestaurantMonitor | None,
        *,
        every: float = 30.0,
        client: BetaClient | None = None,
        outbox: Outbox | None = None,
        analysis_id: str | None = None,
        log=None,
        decode=None,
        clock=time.monotonic,
        render_images: bool = True,
        gestion: "GestionConfig | None" = None,
    ) -> None:
        self.analyzer = analyzer
        self.monitor = monitor
        self.gestion = gestion
        self.paused = False
        self.every = every
        self.client = client
        self.outbox = outbox
        self.analysis_id = analysis_id or str(uuid4())
        self.log = log or (lambda message: print(message, file=sys.stderr))
        self.decode = decode
        self.clock = clock
        self.render_images = render_images
        self.stats = {"analyses": 0, "events": 0, "errors": 0, "last_ms": 0.0}
        self.last_snapshot: dict | None = None
        self._last_start: float | None = None
        self._lock = threading.Lock()
        self._busy = False
        self._thread: threading.Thread | None = None

    def submit(self, frame: CapturedFrame, *, block: bool = False) -> bool:
        now = self.clock()
        with self._lock:
            if self._busy or (self._last_start is not None and now - self._last_start < self.every):
                return False
            self._busy = True
            self._last_start = now
        if block:
            self._process(frame)
        else:
            self._thread = threading.Thread(target=self._process, args=(frame,), daemon=True)
            self._thread.start()
        return True

    def close(self, timeout: float = 120.0) -> None:
        if self._thread is not None:
            self._thread.join(timeout=timeout)
        if self.client and self.outbox:
            self._flush()

    def _flush(self) -> None:
        try:
            self.outbox.flush(self.client)
        except BridgeError as error:
            self.stats["errors"] += 1
            self.log(f"Mesas: eventos en cola, se reintentará ({error})")

    def _process(self, frame: CapturedFrame) -> None:
        try:
            t0 = time.monotonic()
            if self.decode is not None:
                rgb = self.decode(frame.jpeg)
            else:
                from detectores import decode_rgb

                rgb = decode_rgb(frame.jpeg)
            if self.gestion is not None and not self._follow_gestion(rgb.shape[1], rgb.shape[0]):
                return
            people, details, tables = self.analyzer.analyze(rgb)
            events = self.monitor.observe(frame.captured_at, people, frame_seq=frame.seq)
            snapshot = self.monitor.snapshot()
            self.last_snapshot = snapshot
            self.stats["analyses"] += 1
            self.stats["last_ms"] = round((time.monotonic() - t0) * 1000, 1)
            for event in events:
                self.stats["events"] += 1
                self.log(json.dumps({k: v for k, v in event.items() if k != "at"}, ensure_ascii=False))
                body = api_event(event, analysis_id=self.analysis_id)
                if body is not None and self.client and self.outbox:
                    self.outbox.enqueue(self.client, body)
            if self.client:
                if self.outbox:
                    self._flush()
                annotated = None
                if self.render_images:
                    try:
                        annotated = render(rgb, self.analyzer.zones, snapshot, details, tables)
                    except Exception as error:  # la imagen es opcional; el conteo no
                        self.log(f"Mesas: no se pudo dibujar la imagen ({error})")
                payload = {**snapshot, "frameSeq": frame.seq}
                if annotated:
                    payload["annotatedJpeg"] = base64.b64encode(annotated).decode("ascii")
                try:
                    self.client.request(self.client.base + "/tables-state", "POST", payload)
                except BridgeError as error:
                    self.stats["errors"] += 1
                    self.log(f"Mesas: no se publicó el estado ({error})")
        except Exception as error:
            self.stats["errors"] += 1
            self.log(f"Mesas: análisis fallido, se reintenta en el siguiente ciclo ({error})")
        finally:
            with self._lock:
                self._busy = False

    def _follow_gestion(self, width: int, height: int) -> bool:
        """Aplica lo que Gestión decidió: análisis en pausa o activo, y zonas actuales."""
        update = self.gestion.poll(width, height)
        if update is None:
            return self.monitor is not None and not self.paused
        active, zones, threshold = update
        if not active or not zones:
            if not self.paused:
                self.log(
                    "Mesas: análisis en pausa; inícialo en Gestión > Visión y zonas"
                    if not active
                    else "Mesas: no hay zonas de mesa; márcalas en Gestión > Visión y zonas"
                )
            self.paused = True
            return False
        if self.paused:
            self.log(f"Mesas: análisis activo con {len(zones)} zonas")
        self.paused = False
        self.monitor = self.gestion.monitor(zones, threshold)
        self.analyzer.zones = zones
        self.analyzer._masks_size = None
        return True


class GestionConfig:
    """Lee `/vision/config` en cada ciclo para seguir las zonas y el encendido de Gestión.

    `poll` devuelve `None` si nada cambió, o `(activo, zonas, umbral)` si cambió.
    Un fallo de la API conserva lo último que se supo.
    """

    def __init__(self, client: BetaClient, settings: dict, log=None) -> None:
        self.client = client
        self.settings = settings
        self.log = log or (lambda message: print(message, file=sys.stderr))
        self._key: str | None = None

    def poll(self, width: int, height: int):
        try:
            config = self.client.config()
        except BridgeError as error:
            self.log(f"Mesas: no se pudo leer la configuración de Gestión ({error})")
            return None
        active = bool(config.get("analysisActive", True))
        labels = [(t.get("id"), t.get("label")) for t in config.get("tables", [])]
        key = json.dumps([active, config.get("zones"), labels, config.get("thresholdSeconds"), width, height])
        if key == self._key:
            return None
        self._key = key
        return active, zones_from_config(config, width, height), float(config["thresholdSeconds"])

    def monitor(self, zones: list[TableZone], threshold: float) -> RestaurantMonitor:
        return RestaurantMonitor(
            zones,
            threshold_sec=threshold,
            occupy_after_sec=float(self.settings.get("occupy_after_sec", DEFAULT_OCCUPY_AFTER_SEC)),
            free_after_sec=float(self.settings.get("free_after_sec", DEFAULT_FREE_AFTER_SEC)),
            # Al iniciar el análisis (o tras cambiar zonas en Gestión) la gente que ya
            # está sentada cuenta desde el primer cuadro analizado.
            occupy_on_start=True,
        )


def person_backend(args) -> str:
    """rtmo, pose o caja. `auto` usa RTMO si hay pesos ONNX y si no Keypoint R-CNN."""
    choice = getattr(args, "personas", "auto") or "auto"
    if choice == "auto":
        return "rtmo" if getattr(args, "rtmo_pesos", None) else "pose"
    return choice


def build_pipeline(args, *, tables: bool = False):
    """Mesas: siempre Mask R-CNN (Meta). Personas: RTMO-s en OpenCV DNN, Keypoint R-CNN o Mask R-CNN."""
    from detectores import (
        Detectron2Detector,
        KeypointPersonDetector,
        Pipeline,
        RtmoPersonDetector,
        Sam21BoxRefiner,
    )

    backend = "caja" if tables else person_backend(args)
    if backend == "caja":
        detector = Detectron2Detector(
            weights=args.detectron_pesos,
            device=args.dispositivo,
            table_score=getattr(args, "umbral_mesa", 0.3),
            max_table_fraction=getattr(args, "mesa_max", 0.2),
        )
    elif backend == "rtmo":
        if not getattr(args, "rtmo_pesos", None):
            raise SystemExit("--personas rtmo necesita --rtmo-pesos (end2end.onnx de RTMO-s)")
        detector = RtmoPersonDetector(weights=str(args.rtmo_pesos))
    else:
        detector = KeypointPersonDetector(
            weights=getattr(args, "keypoints_pesos", None), device=args.dispositivo
        )
    refiner = Sam21BoxRefiner(str(args.sam_pesos), device=args.dispositivo) if args.sam_pesos else None
    return Pipeline(detector, refiner)


def build_worker(args, client: BetaClient, *, width: int, height: int) -> OccupancyWorker:
    """Arma el analizador; zonas, umbral y encendido se siguen leyendo de Gestión en cada ciclo."""
    settings = load_settings(args.mesas_config)
    gestion = GestionConfig(client, settings)
    analyzer = FrameAnalyzer(build_pipeline(args), [], RoleRules.from_dict(settings.get("roles")))
    worker = OccupancyWorker(
        analyzer,
        None,
        every=args.mesas_cada,
        client=client,
        outbox=Outbox(args.outbox),
        gestion=gestion,
    )
    worker._follow_gestion(width, height)
    return worker


def add_model_args(parser) -> None:
    parser.add_argument("--detectron-pesos", help="Pesos de Mask R-CNN (ruta local o URL del model zoo)")
    parser.add_argument("--keypoints-pesos", help="Pesos de Keypoint R-CNN (ruta local o URL del model zoo)")
    parser.add_argument(
        "--personas",
        choices=["auto", "rtmo", "pose", "caja"],
        default="auto",
        help=(
            "rtmo: RTMO-s en OpenCV DNN (~0.4 s/cuadro en CPU); pose: Keypoint R-CNN de Meta;"
            " caja: Mask R-CNN y forma de la caja; auto: rtmo si hay --rtmo-pesos, si no pose"
        ),
    )
    parser.add_argument("--rtmo-pesos", type=Path, help="end2end.onnx de RTMO-s (OpenMMLab, Apache-2.0)")
    parser.add_argument("--sam-pesos", type=Path, help="sam2.1_hiera_tiny.pt para afinar máscaras (opcional)")
    parser.add_argument("--dispositivo", default="cpu", help="cpu o cuda")
    parser.add_argument(
        "--umbral-mesa", type=float, default=0.3, help="Confianza mínima para aceptar una mesa (0-1)"
    )
    parser.add_argument(
        "--mesa-max",
        type=float,
        default=0.2,
        help="Fracción máxima del cuadro que puede ocupar una mesa; las más grandes se descartan",
    )
    parser.add_argument(
        "--mesas-config", type=Path, default=DEFAULT_SETTINGS, help="JSON con uniforme y ajustes"
    )


def propose_zones(
    tables: list, width: int, height: int, *, margin_x=0.15, margin_y=0.25
) -> list[list[list[float]]]:
    """Zona de cada mesa: su caja ampliada para incluir sillas y comensales, normalizada 0..1."""
    zones = []
    for det in sorted(tables, key=lambda d: ((d.box[1] + d.box[3]) // 2 // max(1, height // 4), d.box[0])):
        x1, y1, x2, y2 = det.box
        w, h = x2 - x1, y2 - y1
        x1, x2 = max(0.0, x1 - margin_x * w), min(width - 1.0, x2 + margin_x * w)
        y1, y2 = max(0.0, y1 - margin_y * h), min(height - 1.0, y2 + margin_y * h)
        zones.append(
            [[round(x / width, 4), round(y / height, 4)] for x, y in ((x1, y1), (x2, y1), (x2, y2), (x1, y2))]
        )
    return zones


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--api", default="http://127.0.0.1:3150")
    parser.add_argument("--restaurant", default="demo")
    commands = parser.add_subparsers(dest="command", required=True)

    cal = commands.add_parser("calibrar", help="Detectar mesas y proponer zonas para Gestión")
    cal.add_argument("--imagen", type=Path, required=True, help="JPEG del salón con las mesas visibles")
    cal.add_argument(
        "--aplicar", action="store_true", help="Guardar las zonas en Gestión (sesión de gerente)"
    )
    cal.add_argument("--token-env", default="BETA_MANAGER_TOKEN")
    cal.add_argument("--salida", type=Path, help="Guardar la imagen con las mesas detectadas")
    add_model_args(cal)

    uni = commands.add_parser("uniforme", help="Calibrar el color del uniforme del staff")
    uni.add_argument("--imagen", type=Path, required=True, help="JPEG con una persona del staff")
    uni.add_argument(
        "--caja",
        type=float,
        nargs=4,
        metavar=("X1", "Y1", "X2", "Y2"),
        help="Caja del staff si hay varias personas",
    )
    add_model_args(uni)

    test = commands.add_parser("probar", help="Analizar un JPEG con las zonas de Gestión y medir el tiempo")
    test.add_argument("--imagen", type=Path, required=True)
    test.add_argument("--salida", type=Path, required=True, help="JPEG anotado de salida")
    test.add_argument("--token-env", default="BETA_VISION_TOKEN")
    add_model_args(test)
    args = parser.parse_args()

    try:
        jpeg = args.imagen.read_bytes()
        from detectores import decode_rgb

        rgb = decode_rgb(jpeg)
        height, width = rgb.shape[:2]
        pipeline = build_pipeline(args, tables=args.command == "calibrar")
        t0 = time.monotonic()
        detections = pipeline.run(rgb)
        elapsed_ms = round((time.monotonic() - t0) * 1000, 1)

        if args.command == "calibrar":
            tables = [d for d in detections if d.kind == "table"]
            proposals = propose_zones(tables, width, height)
            ordered = sorted(
                tables, key=lambda d: ((d.box[1] + d.box[3]) // 2 // max(1, height // 4), d.box[0])
            )
            result = {
                "mesasDetectadas": len(tables),
                "ms": elapsed_ms,
                "mesas": [
                    {
                        "mesa": i + 1,
                        "score": round(d.score, 3),
                        "caja": [round(v) for v in d.box],
                        "fraccionCuadro": round(
                            (d.box[2] - d.box[0]) * (d.box[3] - d.box[1]) / (width * height), 3
                        ),
                    }
                    for i, d in enumerate(ordered)
                ],
                "zonas": proposals,
            }
            if args.salida:
                zones = [
                    TableZone(f"z{i}", f"Mesa {i + 1}", [[x * width, y * height] for x, y in pts])
                    for i, pts in enumerate(proposals)
                ]
                snap = {
                    "counts": {"tables": len(zones), "occupied": 0, "free": len(zones), "unattended": 0},
                    "tables": [],
                }
                args.salida.write_bytes(render(rgb, zones, snap, [], tables) or b"")
            if args.aplicar:
                client = BetaClient(args.api, os.environ.get(args.token_env, ""), args.restaurant)
                base = client.base.rsplit("/vision", 1)[0]
                active = [t for t in client.request(base + "/tables") if t.get("active", True)]
                active.sort(key=lambda t: (t.get("label", ""), t["id"]))
                saved = []
                for table, points in zip(active, proposals):
                    client.request(base + "/zones", "POST", {"tableId": table["id"], "points": points})
                    saved.append({"tableId": table["id"], "label": table.get("label")})
                result["guardadas"] = saved
                if len(proposals) > len(active):
                    result["aviso"] = (
                        "Hay más mesas detectadas que mesas activas en Gestión; crea las faltantes."
                    )
                result["nota"] = "Revisa en Gestión > Visión y zonas que cada zona quedó en la mesa correcta."
        elif args.command == "uniforme":
            people = [d for d in detections if d.kind == "person"]
            if args.caja:
                cx, cy = (args.caja[0] + args.caja[2]) / 2, (args.caja[1] + args.caja[3]) / 2
                people = [d for d in people if d.box[0] <= cx <= d.box[2] and d.box[1] <= cy <= d.box[3]]
            if len(people) != 1:
                raise ValueError(
                    f"Se esperaba una persona del staff y se encontraron {len(people)}; usa --caja"
                )
            color = torso_color(rgb, people[0].box, people[0].mask, people[0].keypoints)
            if color is None:
                raise ValueError("No se pudo medir el color del torso")
            settings = load_settings(args.mesas_config)
            settings.setdefault("roles", {})["uniform"] = UniformProfile.from_rgb(color).to_dict()
            args.mesas_config.parent.mkdir(parents=True, exist_ok=True)
            args.mesas_config.write_text(json.dumps(settings, indent=2), encoding="utf-8")
            result = {"guardado": str(args.mesas_config), "uniforme": settings["roles"]["uniform"]}
        else:
            client = BetaClient(args.api, os.environ.get(args.token_env, ""), args.restaurant)
            config = client.config()
            zones = zones_from_config(config, width, height)
            settings = load_settings(args.mesas_config)

            class _Fixed:
                def run(self, _rgb):
                    return detections

            analyzer = FrameAnalyzer(_Fixed(), zones, RoleRules.from_dict(settings.get("roles")))
            people, details, tables = analyzer.analyze(rgb)
            monitor = RestaurantMonitor(
                zones, threshold_sec=float(config["thresholdSeconds"]), occupy_after_sec=0
            )
            monitor.observe(iso_time(time.time()), people)
            snapshot = monitor.snapshot()
            args.salida.write_bytes(render(rgb, zones, snapshot, details, tables) or b"")
            result = {
                "ms": elapsed_ms,
                "personas": details,
                "mesasDetectadas": len(tables),
                "conteo": snapshot["counts"],
                "salida": str(args.salida),
            }
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except (BridgeError, ValueError, OSError, KeyError) as error:
        parser.exit(1, f"Error: {error}\n")


if __name__ == "__main__":
    main()
