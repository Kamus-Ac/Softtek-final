from typing import Protocol

from restaurant_backend.vision.rules import Observation


class Detector(Protocol):
    """Frontera para DINO/SAM: observaciones, no cambios directos a la base de datos."""

    def observe(self, frame: bytes) -> list[Observation]: ...


class DinoSamDetector:
    def observe(self, frame: bytes) -> list[Observation]:
        raise NotImplementedError(
            "La inferencia DINO/SAM requiere pesos, GPU y validación. Use el adaptador guiado mientras tanto."
        )
