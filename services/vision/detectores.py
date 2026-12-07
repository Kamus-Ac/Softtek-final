"""Detección automática de personas y mesas: modelos de Meta y RTMO-s en OpenCV DNN.

- Detectron2 (Meta FAIR), Mask R-CNN R50-FPN entrenado en COCO: encuentra cada
  `person` y `dining table` del cuadro sin marcar nada a mano.
- SAM 2.1 (opcional): recibe las cajas de Detectron2 como indicaciones y devuelve
  máscaras más finas para medir cuánto de cada persona cae en la zona de la mesa.

Ambos se cargan perezosamente: importar este módulo no requiere PyTorch.
"""

import io
from dataclasses import dataclass

COCO_PERSON = 0
COCO_DINING_TABLE = 60
DEFAULT_D2_CONFIG = "COCO-InstanceSegmentation/mask_rcnn_R_50_FPN_3x.yaml"
DEFAULT_KEYPOINT_CONFIG = "COCO-Keypoints/keypoint_rcnn_R_50_FPN_3x.yaml"
# Índices COCO de los 17 puntos del cuerpo que usa Keypoint R-CNN.
SHOULDERS, HIPS, KNEES = (5, 6), (11, 12), (13, 14)
DEFAULT_SAM_CONFIG = "configs/sam2.1/sam2.1_hiera_t.yaml"


@dataclass
class Detection:
    kind: str  # "person" | "table"
    box: list[float]  # [x1, y1, x2, y2] en píxeles
    score: float
    mask: object | None = None  # numpy bool (alto, ancho) o None
    keypoints: list[list[float]] | None = None  # 17 × [x, y, confianza] (Keypoint R-CNN)


def decode_rgb(jpeg: bytes):
    """JPEG → arreglo numpy RGB (alto, ancho, 3)."""
    import numpy as np
    from PIL import Image

    with Image.open(io.BytesIO(jpeg)) as image:
        return np.asarray(image.convert("RGB"))


def _area(box: list[float]) -> float:
    return max(0.0, box[2] - box[0]) * max(0.0, box[3] - box[1])


def _intersection(a: list[float], b: list[float]) -> float:
    return _area([max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])])


def filter_tables(
    detections: list[Detection], width: int, height: int, max_fraction: float = 0.2
) -> list[Detection]:
    """Descarta "mesas" imposibles para una cámara fija del salón.

    - Cajas que ocupan más de `max_fraction` del cuadro: suelen ser una mesa de
      primer plano unida a lo que tiene encima, o varias mesas juntas.
    - Cajas que contienen casi por completo a otra mesa ya aceptada (duplicados
      agrupados de Mask R-CNN); se conserva la más pequeña.
    """
    frame = float(width * height) or 1.0
    tables = sorted(
        (d for d in detections if d.kind == "table" and _area(d.box) / frame <= max_fraction),
        key=lambda d: _area(d.box),
    )
    kept: list[Detection] = []
    for det in tables:
        if any(_intersection(det.box, k.box) >= 0.8 * _area(k.box) for k in kept):
            continue
        kept.append(det)
    return [d for d in detections if d.kind != "table"] + kept


def filter_people(
    detections: list[Detection],
    width: int,
    height: int,
    *,
    min_height_fraction: float = 0.08,
    min_keypoint_score: float = 0.3,
) -> list[Detection]:
    """Quita personas falsas antes de contar.

    - Cajas diminutas (menos del 8 % del alto del cuadro): reflejos, carteles.
    - Una "persona" casi entera dentro de otra mucho más grande: una cara impresa
      en la playera o un cuadro en la pared detrás de alguien.
    - Con puntos del cuerpo: si no se ve ni un hombro ni una cadera, no es un cuerpo.
    """
    people = [d for d in detections if d.kind == "person"]
    kept: list[Detection] = []
    for det in people:
        if det.box[3] - det.box[1] < min_height_fraction * height:
            continue
        if det.keypoints is not None and not any(
            det.keypoints[i][2] >= min_keypoint_score for i in (*SHOULDERS, *HIPS)
        ):
            continue
        area = _area(det.box) or 1.0
        nested = any(
            other is not det
            and _area(other.box) >= 2 * area
            and _intersection(det.box, other.box) >= 0.85 * area
            for other in people
        )
        if not nested:
            kept.append(det)
    return [d for d in detections if d.kind != "person"] + kept


D2_KEYPOINT_VISIBLE = 0.05


def _d2_visibility(keypoints: list[list[float]]) -> list[list[float]]:
    """Keypoint R-CNN no da probabilidades: su tercera columna es el logit del mapa de
    calor (puede valer 0.1 en un hombro bien visible). Detectron2 dibuja un punto desde
    0.05, así que ese es el corte; se traduce a 1.0/0.0 para que `filter_people` y
    `roles.py` usen el mismo umbral 0-1 que con modelos que sí dan confianza."""
    return [[x, y, 1.0 if c >= D2_KEYPOINT_VISIBLE else 0.0] for x, y, c in keypoints]


class KeypointPersonDetector:
    """Keypoint R-CNN (Detectron2, COCO): personas con 17 puntos del cuerpo.

    Los puntos permiten saber si alguien está sentado o de pie por el ángulo del
    muslo, en lugar de adivinarlo por la forma de su caja.
    """

    def __init__(
        self,
        *,
        weights: str | None = None,
        config_name: str = DEFAULT_KEYPOINT_CONFIG,
        device: str = "cpu",
        person_score: float = 0.6,
    ) -> None:
        self.weights = weights
        self.config_name = config_name
        self.device = device
        self.person_score = person_score
        self._predictor = None

    def _ensure(self):
        if self._predictor is None:
            from detectron2 import model_zoo
            from detectron2.config import get_cfg
            from detectron2.engine import DefaultPredictor

            cfg = get_cfg()
            cfg.merge_from_file(model_zoo.get_config_file(self.config_name))
            cfg.MODEL.WEIGHTS = self.weights or model_zoo.get_checkpoint_url(self.config_name)
            cfg.MODEL.DEVICE = self.device
            cfg.MODEL.ROI_HEADS.SCORE_THRESH_TEST = self.person_score
            self._predictor = DefaultPredictor(cfg)
        return self._predictor

    def detect(self, rgb) -> list[Detection]:
        instances = self._ensure()(rgb[:, :, ::-1])["instances"].to("cpu")
        boxes = instances.pred_boxes.tensor.tolist()
        scores = instances.scores.tolist()
        keypoints = (
            [_d2_visibility(kps) for kps in instances.pred_keypoints.tolist()]
            if instances.has("pred_keypoints")
            else [None] * len(boxes)
        )
        found = [
            Detection("person", [float(v) for v in box], float(score), None, kps)
            for box, score, kps in zip(boxes, scores, keypoints)
            if score >= self.person_score
        ]
        return filter_people(found, rgb.shape[1], rgb.shape[0])


class RtmoPersonDetector:
    """RTMO-s (OpenMMLab, Apache-2.0) con OpenCV DNN: personas y 17 puntos COCO en una pasada.

    Alternativa rápida para CPU a Keypoint R-CNN: mismos 17 puntos en el mismo orden,
    así que `posture_from_keypoints` y `filter_people` no cambian. No necesita PyTorch:
    solo `cv2.dnn` y el `end2end.onnx` del paquete ONNX oficial de RTMO.
    """

    INPUT = 640
    PAD = 114

    def __init__(self, *, weights: str, person_score: float = 0.5) -> None:
        self.weights = weights
        self.person_score = person_score

    def _ensure(self):
        # Red nueva en cada cuadro: OpenCV 5.1 cierra el proceso (0xC0000409) si la
        # misma red vuelve a ejecutarse cuando cambia el número de detecciones que
        # devuelve su NMS interno. Cargarla cuesta ~0.16 s en la laptop de la demo.
        import cv2

        return cv2.dnn.readNetFromONNX(str(self.weights))

    def detect(self, rgb) -> list[Detection]:
        import cv2
        import numpy as np

        height, width = rgb.shape[:2]
        ratio = min(self.INPUT / height, self.INPUT / width)
        resized = cv2.resize(rgb[:, :, ::-1], (round(width * ratio), round(height * ratio)))
        canvas = np.full((self.INPUT, self.INPUT, 3), self.PAD, dtype=np.uint8)
        canvas[: resized.shape[0], : resized.shape[1]] = resized
        blob = canvas.transpose(2, 0, 1)[None].astype(np.float32)
        net = self._ensure()
        net.setInput(blob)
        dets, keypoints = net.forward(["dets", "keypoints"])
        found = []
        for det, kps in zip(dets.reshape(-1, 5), keypoints.reshape(-1, 17, 3)):
            score = float(det[4])
            if score < self.person_score:
                continue
            box = [float(min(max(v / ratio, 0), limit)) for v, limit in zip(det[:4], (width, height) * 2)]
            points = [[float(x / ratio), float(y / ratio), float(c)] for x, y, c in kps]
            found.append(Detection("person", box, score, None, points))
        return filter_people(found, width, height)


class Detectron2Detector:
    def __init__(
        self,
        *,
        weights: str | None = None,
        config_name: str = DEFAULT_D2_CONFIG,
        device: str = "cpu",
        person_score: float = 0.6,
        table_score: float = 0.3,
        max_table_fraction: float = 0.2,
    ) -> None:
        self.weights = weights
        self.config_name = config_name
        self.device = device
        self.person_score = person_score
        self.table_score = table_score
        self.max_table_fraction = max_table_fraction
        self._predictor = None

    def _ensure(self):
        if self._predictor is None:
            from detectron2 import model_zoo
            from detectron2.config import get_cfg
            from detectron2.engine import DefaultPredictor

            cfg = get_cfg()
            cfg.merge_from_file(model_zoo.get_config_file(self.config_name))
            cfg.MODEL.WEIGHTS = self.weights or model_zoo.get_checkpoint_url(self.config_name)
            cfg.MODEL.DEVICE = self.device
            cfg.MODEL.ROI_HEADS.SCORE_THRESH_TEST = min(self.person_score, self.table_score)
            self._predictor = DefaultPredictor(cfg)
        return self._predictor

    def detect(self, rgb) -> list[Detection]:
        predictor = self._ensure()
        # DefaultPredictor espera BGR, como OpenCV.
        instances = predictor(rgb[:, :, ::-1])["instances"].to("cpu")
        classes = instances.pred_classes.tolist()
        scores = instances.scores.tolist()
        boxes = instances.pred_boxes.tensor.tolist()
        masks = instances.pred_masks.numpy() if instances.has("pred_masks") else [None] * len(classes)
        found: list[Detection] = []
        for cls, score, box, mask in zip(classes, scores, boxes, masks):
            if cls == COCO_PERSON and score >= self.person_score:
                found.append(Detection("person", [float(v) for v in box], float(score), mask))
            elif cls == COCO_DINING_TABLE and score >= self.table_score:
                found.append(Detection("table", [float(v) for v in box], float(score), mask))
        found = filter_people(found, rgb.shape[1], rgb.shape[0])
        return filter_tables(found, rgb.shape[1], rgb.shape[0], self.max_table_fraction)


class Sam21BoxRefiner:
    """Afina las máscaras con SAM 2.1 usando las cajas de Detectron2 como indicaciones."""

    def __init__(self, weights: str, *, config_name: str = DEFAULT_SAM_CONFIG, device: str = "cpu") -> None:
        self.weights = weights
        self.config_name = config_name
        self.device = device
        self._predictor = None

    def _ensure(self):
        if self._predictor is None:
            from sam2.build_sam import build_sam2
            from sam2.sam2_image_predictor import SAM2ImagePredictor

            model = build_sam2(self.config_name, self.weights, device=self.device)
            self._predictor = SAM2ImagePredictor(model)
        return self._predictor

    def refine(self, rgb, detections: list[Detection]) -> list[Detection]:
        if not detections:
            return detections
        import numpy as np
        import torch

        predictor = self._ensure()
        with torch.inference_mode():
            predictor.set_image(rgb)
            masks, _, _ = predictor.predict(
                box=np.asarray([d.box for d in detections], dtype=np.float32),
                multimask_output=False,
            )
        masks = np.asarray(masks)
        if masks.ndim == 3:  # una sola caja → (1, alto, ancho)
            masks = masks[:, None]
        for det, mask in zip(detections, masks):
            refined = mask[0] > 0
            if refined.sum() >= 16:
                det.mask = refined
        return detections


class Pipeline:
    """Detectron2 encuentra personas y mesas; SAM 2.1 (si hay pesos) afina sus máscaras."""

    def __init__(self, detector, refiner=None) -> None:
        self.detector = detector
        self.refiner = refiner
        self.last_refine_error: str | None = None

    def run(self, rgb) -> list[Detection]:
        detections = self.detector.detect(rgb)
        if self.refiner is not None:
            try:
                detections = self.refiner.refine(rgb, detections)
                self.last_refine_error = None
            except Exception as error:  # se conservan las máscaras de Mask R-CNN
                self.last_refine_error = str(error)
        return detections
