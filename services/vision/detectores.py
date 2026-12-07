"""Detección automática de personas y mesas con modelos de Meta.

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
DEFAULT_SAM_CONFIG = "configs/sam2.1/sam2.1_hiera_t.yaml"


@dataclass
class Detection:
    kind: str  # "person" | "table"
    box: list[float]  # [x1, y1, x2, y2] en píxeles
    score: float
    mask: object | None = None  # numpy bool (alto, ancho) o None


def decode_rgb(jpeg: bytes):
    """JPEG → arreglo numpy RGB (alto, ancho, 3)."""
    import numpy as np
    from PIL import Image

    with Image.open(io.BytesIO(jpeg)) as image:
        return np.asarray(image.convert("RGB"))


class Detectron2Detector:
    def __init__(
        self,
        *,
        weights: str | None = None,
        config_name: str = DEFAULT_D2_CONFIG,
        device: str = "cpu",
        person_score: float = 0.6,
        table_score: float = 0.4,
    ) -> None:
        self.weights = weights
        self.config_name = config_name
        self.device = device
        self.person_score = person_score
        self.table_score = table_score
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
        return found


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
