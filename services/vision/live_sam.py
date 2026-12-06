"""Inferencia real SAM 2.1 Tiny por ventanas acotadas para Visión en vivo.

Características:
- Segmenta mesas físicas (kind="table") y personas (kind="person") usando puntos o cajas.
- Permite añadir personas después de arrancar mediante `enter_frame` o recargando
  en caliente el archivo JSON de semillas (`seeds_file`) al iniciar cada ventana.
- Mantiene memoria y latencia acotadas procesando ventanas de `window_frames` JPEG
  y reinicializando objetos entre ventanas con sus últimas cajas/centroides válidos.
- Asocia cada máscara exactamente a `(frame_seq, captured_at)` y comprime el JPEG
  anotado para garantizar <= 700000 bytes.
- Degrada con seguridad (`status="degraded"`) si SAM falla o excede el presupuesto.
"""

import io
import json
import time
from dataclasses import dataclass, field
from pathlib import Path
from tempfile import TemporaryDirectory

from capture import MAX_JPEG_BYTES, CapturedFrame

TABLE_COLOR = (46, 204, 113)
PERSON_COLORS = [
    (253, 149, 48),
    (39, 177, 247),
    (232, 93, 117),
    (186, 130, 255),
]


@dataclass
class ObjectSeed:
    obj_id: int
    label: str
    kind: str  # "table" | "person"
    points: list[list[float]] = field(default_factory=list)
    box: list[float] | None = None
    enter_frame: int = 0
    fixed: bool = False  # True para mesas fijas: siempre reinicializa con su geometría original


@dataclass
class SamFrameResult:
    frame_seq: int
    captured_at: str
    window_id: int
    analysis_status: str  # "ready" | "pending" | "degraded"
    annotated_jpeg: bytes | None
    segmented_objects: list[dict]
    latency_ms: float
    error: str | None = None


def load_seeds(path: Path) -> tuple[list[ObjectSeed], list[list[int]] | None]:
    """Carga semillas de mesas/personas y zona opcional de Gestión desde un JSON."""
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    seeds: list[ObjectSeed] = []
    seen_ids: set[int] = set()

    def _add(item: dict, default_kind: str, default_fixed: bool) -> None:
        obj_id = int(item["id"])
        if obj_id in seen_ids:
            raise ValueError(f"ID de objeto duplicado en semillas: {obj_id}")
        seen_ids.add(obj_id)
        kind = str(item.get("kind", default_kind))
        if kind not in ("table", "person"):
            raise ValueError(f"Tipo de objeto inválido: {kind}")
        points = [list(map(float, p)) for p in item.get("points", item.get("puntos", []))]
        box = list(map(float, item["box"])) if item.get("box") is not None else None
        if not points and (box is None or len(box) != 4):
            raise ValueError(f"El objeto {obj_id} requiere 'points' o 'box' de 4 coordenadas")
        seeds.append(
            ObjectSeed(
                obj_id=obj_id,
                label=str(item.get("label", f"{kind}-{obj_id}")),
                kind=kind,
                points=points,
                box=box,
                enter_frame=int(item.get("enter_frame", item.get("cuadro", 0))),
                fixed=bool(item.get("fixed", default_fixed)),
            )
        )

    for table in raw.get("tables", []):
        _add(table, "table", True)
    for person in raw.get("people", []):
        _add(person, "person", False)

    # Compatibilidad con demo.json (cliente/mesero + zona)
    if not seeds and ("cliente" in raw or "mesero" in raw):
        zona = raw.get("zona")
        if zona and len(zona) >= 3:
            xs = [p[0] for p in zona]
            ys = [p[1] for p in zona]
            cx = sum(xs) / len(xs)
            cy = sum(ys) / len(ys)
            _add(
                {
                    "id": 100,
                    "label": raw.get("mesa_id", "Mesa"),
                    "kind": "table",
                    "points": [[cx, cy]],
                    "box": [min(xs), min(ys), max(xs), max(ys)],
                    "enter_frame": 0,
                    "fixed": True,
                },
                "table",
                True,
            )
        if "cliente" in raw:
            _add({**raw["cliente"], "label": "Persona 1", "kind": "person"}, "person", False)
        if "mesero" in raw:
            _add({**raw["mesero"], "label": "Persona 2", "kind": "person"}, "person", False)

    zone_poly = raw.get("zona") or raw.get("zone")
    return seeds, zone_poly


def mask_to_prompt(mask_bool) -> tuple[list[list[float]], list[float]] | None:
    """Deriva centroide y bounding box de una máscara booleana para reinicializar la siguiente ventana."""
    import numpy as np

    rows, cols = np.nonzero(mask_bool)
    if rows.size < 16:
        return None
    y1, y2 = float(rows.min()), float(rows.max())
    x1, x2 = float(cols.min()), float(cols.max())
    cx, cy = float(cols.mean()), float(rows.mean())
    return [[cx, cy]], [x1, y1, x2, y2]


def render_annotated_jpeg(
    jpeg_bytes: bytes,
    masks: list[tuple[ObjectSeed, object]],
    *,
    zone_poly: list[list[int]] | None = None,
    source_label: str = "",
    frame_seq: int = 0,
    max_bytes: int = MAX_JPEG_BYTES,
) -> bytes:
    """Dibuja máscaras de mesas/personas y zona de Gestión sobre el JPEG original respetando max_bytes."""
    from PIL import Image, ImageDraw, ImageFont

    with Image.open(io.BytesIO(jpeg_bytes)) as src:
        image = src.convert("RGB")

    person_idx = 0
    legend: list[tuple[str, tuple[int, int, int]]] = []
    for seed, mask_bool in masks:
        if seed.kind == "table":
            color = TABLE_COLOR
        else:
            color = PERSON_COLORS[person_idx % len(PERSON_COLORS)]
            person_idx += 1
        alpha = Image.fromarray(mask_bool.astype("uint8") * 105)
        image.paste(color, (0, 0, *image.size), alpha)
        legend.append((seed.label, color))

    draw = ImageDraw.Draw(image)
    if zone_poly and len(zone_poly) >= 3:
        draw.polygon([tuple(p) for p in zone_poly], outline="#48df97", width=3)

    font = ImageFont.load_default(size=16)
    tables_n = sum(1 for s, _ in masks if s.kind == "table")
    people_n = sum(1 for s, _ in masks if s.kind == "person")
    header = f"SAM 2.1 | #{frame_seq} | Mesas:{tables_n} Personas:{people_n}"
    if source_label:
        header = f"{source_label} | {header}"
    width = int(draw.textlength(header, font=font)) + 24
    draw.rounded_rectangle((10, 10, max(280, width + 10), 62), 8, fill="#17212b")
    draw.text((20, 16), header, font=font, fill="#e8f5ee")
    x = 20
    for label, color in legend[:5]:
        draw.text((x, 38), label, font=font, fill=color)
        x += int(draw.textlength(label, font=font)) + 16

    for quality in (82, 70, 58, 45):
        buf = io.BytesIO()
        image.save(buf, format="JPEG", quality=quality, optimize=True)
        out = buf.getvalue()
        if len(out) <= max_bytes:
            return out
    raise ValueError(f"El JPEG anotado supera {max_bytes} bytes incluso a calidad mínima")


class WindowedSamEngine:
    """Ejecuta SAM 2.1 Tiny en ventanas finitas con reinicialización y recarga en caliente de semillas."""

    def __init__(
        self,
        weights_path: Path,
        seeds_path: Path,
        *,
        window_frames: int = 8,
        device: str = "cpu",
        config_name: str = "configs/sam2.1/sam2.1_hiera_t.yaml",
        max_jpeg_bytes: int = MAX_JPEG_BYTES,
    ) -> None:
        if window_frames < 1 or window_frames > 60:
            raise ValueError("window_frames debe estar entre 1 y 60")
        self.weights_path = Path(weights_path)
        self.seeds_path = Path(seeds_path)
        self.window_frames = window_frames
        self.device = device
        self.config_name = config_name
        self.max_jpeg_bytes = max_jpeg_bytes
        self._predictor = None
        self._seeds: list[ObjectSeed] = []
        self._zone_poly: list[list[int]] | None = None
        self._seeds_mtime: float = -1.0
        self._last_prompts: dict[int, tuple[list[list[float]], list[float]]] = {}
        self._window_id = 0
        self._total_frames = 0
        self._total_infer_sec = 0.0
        self.reload_seeds_if_changed()

    def reload_seeds_if_changed(self) -> bool:
        mtime = self.seeds_path.stat().st_mtime
        if mtime != self._seeds_mtime:
            self._seeds, self._zone_poly = load_seeds(self.seeds_path)
            self._seeds_mtime = mtime
            return True
        return False

    def _ensure_predictor(self):
        if self._predictor is None:
            if not self.weights_path.is_file():
                raise FileNotFoundError(f"No se encontraron los pesos SAM 2.1 en {self.weights_path}")
            from sam2.build_sam import build_sam2_video_predictor

            self._predictor = build_sam2_video_predictor(
                self.config_name,
                str(self.weights_path),
                device=self.device,
                apply_postprocessing=False,
            )
        return self._predictor

    @property
    def avg_inference_fps(self) -> float:
        return round(self._total_frames / self._total_infer_sec, 3) if self._total_infer_sec > 0 else 0.0

    @property
    def avg_latency_ms(self) -> float:
        return (
            round((self._total_infer_sec / self._total_frames) * 1000, 1) if self._total_frames > 0 else 0.0
        )

    def process_window(self, frames: list[CapturedFrame]) -> list[SamFrameResult]:
        """Procesa una ventana finita de cuadros y devuelve resultados ligados a cada (seq, captured_at)."""
        if not frames:
            return []
        self._window_id += 1
        win_id = self._window_id
        t0 = time.monotonic()
        try:
            self.reload_seeds_if_changed()
            predictor = self._ensure_predictor()
            import numpy as np

            with TemporaryDirectory(prefix="sam2_win_") as tmp:
                tmp_path = Path(tmp)
                for idx, frame in enumerate(frames):
                    (tmp_path / f"{idx:05d}.jpg").write_bytes(frame.jpeg)

                state = predictor.init_state(str(tmp_path))
                seed_by_id = {s.obj_id: s for s in self._seeds}
                active_entries: dict[int, int] = {}
                first_seq = frames[0].seq
                last_seq = frames[-1].seq

                for seed in self._seeds:
                    # Determinar si el objeto entra en esta ventana o ya estaba activo
                    if seed.enter_frame > last_seq:
                        continue
                    if seed.enter_frame >= first_seq:
                        local_idx = seed.enter_frame - first_seq
                        pts = seed.points
                        box = seed.box
                    elif seed.fixed:
                        local_idx = 0
                        pts = seed.points
                        box = seed.box
                    elif seed.obj_id in self._last_prompts:
                        local_idx = 0
                        pts, box = self._last_prompts[seed.obj_id]
                    else:
                        # Objeto añadido en caliente desde seeds_file después de arrancar
                        local_idx = 0
                        pts = seed.points
                        box = seed.box

                    active_entries[seed.obj_id] = local_idx
                    kwargs: dict = {"inference_state": state, "frame_idx": local_idx, "obj_id": seed.obj_id}
                    if pts:
                        kwargs["points"] = np.asarray(pts, dtype=np.float32)
                        kwargs["labels"] = np.ones(len(pts), dtype=np.int32)
                    if box is not None:
                        kwargs["box"] = np.asarray(box, dtype=np.float32)
                    predictor.add_new_points_or_box(**kwargs)

                if not active_entries:
                    elapsed_ms = (time.monotonic() - t0) * 1000
                    return [
                        SamFrameResult(
                            frame_seq=f.seq,
                            captured_at=f.captured_at,
                            window_id=win_id,
                            analysis_status="pending",
                            annotated_jpeg=None,
                            segmented_objects=[],
                            latency_ms=round(elapsed_ms / len(frames), 1),
                        )
                        for f in frames
                    ]

                results: list[SamFrameResult] = []
                last_window_masks: dict[int, object] = {}
                for local_idx, obj_ids, masks in predictor.propagate_in_video(state, start_frame_idx=0):
                    frame = frames[local_idx]
                    visible: list[tuple[ObjectSeed, object]] = []
                    meta: list[dict] = []
                    for obj_id, mask in zip(obj_ids, masks):
                        oid = int(obj_id)
                        if local_idx < active_entries.get(oid, 0):
                            continue
                        mask_bool = (mask[0] > 0).cpu().numpy()
                        area = int(mask_bool.sum())
                        if area > 0:
                            seed = seed_by_id[oid]
                            visible.append((seed, mask_bool))
                            meta.append({"id": oid, "label": seed.label, "kind": seed.kind, "pixels": area})
                            if local_idx == len(frames) - 1:
                                last_window_masks[oid] = mask_bool

                    annotated = render_annotated_jpeg(
                        frame.jpeg,
                        visible,
                        zone_poly=self._zone_poly,
                        source_label=frame.source_label,
                        frame_seq=frame.seq,
                        max_bytes=self.max_jpeg_bytes,
                    )
                    results.append(
                        SamFrameResult(
                            frame_seq=frame.seq,
                            captured_at=frame.captured_at,
                            window_id=win_id,
                            analysis_status="ready",
                            annotated_jpeg=annotated,
                            segmented_objects=meta,
                            latency_ms=0.0,
                        )
                    )

                # Actualizar prompts de reinicialización para la siguiente ventana
                for oid, mask_bool in last_window_masks.items():
                    if not seed_by_id[oid].fixed:
                        prompt = mask_to_prompt(mask_bool)
                        if prompt is not None:
                            self._last_prompts[oid] = prompt

            elapsed = time.monotonic() - t0
            self._total_frames += len(frames)
            self._total_infer_sec += elapsed
            per_frame_ms = round((elapsed / len(frames)) * 1000, 1)
            for item in results:
                item.latency_ms = per_frame_ms
            return results
        except Exception as err:
            elapsed_ms = round((time.monotonic() - t0) * 1000, 1)
            return [
                SamFrameResult(
                    frame_seq=f.seq,
                    captured_at=f.captured_at,
                    window_id=win_id,
                    analysis_status="degraded",
                    annotated_jpeg=None,
                    segmented_objects=[],
                    latency_ms=elapsed_ms,
                    error=str(err),
                )
                for f in frames
            ]
