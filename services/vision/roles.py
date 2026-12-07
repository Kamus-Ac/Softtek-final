"""Distinguir staff y clientes sin marcar a nadie a mano.

Solo biblioteca estándar. Reglas que se ven en un solo cuadro (el análisis corre
cada 30-60 s, así que no hay identidad estable entre cuadros):

1. Uniforme (opcional por restaurante): si el gerente calibró el color del torso
   del uniforme, solo cuenta como staff quien lo lleva, de pie o sentado.
2. Postura (sin uniforme calibrado): el staff atiende de pie; el cliente está sentado y la mesa le tapa
   parte del cuerpo, así que su caja es más baja y ancha. Se compara la altura de
   la persona con la de la mesa más cercana y su proporción alto/ancho.

Las medidas son píxeles del cuadro: [x1, y1, x2, y2].
"""

import colorsys
from dataclasses import dataclass

DEFAULT_STANDING_ASPECT = 2.0  # alto/ancho a partir del cual una persona se considera de pie
DEFAULT_STANDING_TABLE_RATIO = 2.2  # alto de persona / alto de la mesa más cercana


@dataclass(frozen=True)
class UniformProfile:
    """Color medio del torso del uniforme en HSV (h 0-360, s y v 0-1)."""

    hue: float
    saturation: float
    value: float
    hue_tolerance: float = 25.0
    saturation_tolerance: float = 0.25
    value_tolerance: float = 0.25

    @classmethod
    def from_rgb(cls, rgb: tuple[float, float, float], **tolerances) -> "UniformProfile":
        h, s, v = colorsys.rgb_to_hsv(*(max(0.0, min(255.0, c)) / 255.0 for c in rgb))
        return cls(h * 360.0, s, v, **tolerances)

    @classmethod
    def from_dict(cls, raw: dict) -> "UniformProfile":
        return cls(
            float(raw["hue"]),
            float(raw["saturation"]),
            float(raw["value"]),
            float(raw.get("hue_tolerance", 25.0)),
            float(raw.get("saturation_tolerance", 0.25)),
            float(raw.get("value_tolerance", 0.25)),
        )

    def to_dict(self) -> dict:
        return {
            "hue": round(self.hue, 2),
            "saturation": round(self.saturation, 4),
            "value": round(self.value, 4),
            "hue_tolerance": self.hue_tolerance,
            "saturation_tolerance": self.saturation_tolerance,
            "value_tolerance": self.value_tolerance,
        }

    def matches(self, rgb: tuple[float, float, float]) -> bool:
        other = UniformProfile.from_rgb(rgb)
        if abs(other.value - self.value) > self.value_tolerance:
            return False
        if abs(other.saturation - self.saturation) > self.saturation_tolerance:
            return False
        # En colores casi grises o muy oscuros el tono no es fiable: basta con s y v.
        if self.saturation < 0.15 or self.value < 0.15:
            return True
        diff = abs(other.hue - self.hue) % 360.0
        return min(diff, 360.0 - diff) <= self.hue_tolerance


def torso_box(box: list[float]) -> list[float]:
    """Franja del torso: entre el 20 % y el 55 % del alto, centrada en el ancho."""
    x1, y1, x2, y2 = box
    w, h = x2 - x1, y2 - y1
    return [x1 + 0.2 * w, y1 + 0.2 * h, x2 - 0.2 * w, y1 + 0.55 * h]


def _center(box: list[float]) -> tuple[float, float]:
    return (box[0] + box[2]) / 2.0, (box[1] + box[3]) / 2.0


def nearest_table(person: list[float], tables: list[list[float]]) -> list[float] | None:
    if not tables:
        return None
    px, py = _center(person)
    return min(tables, key=lambda t: (_center(t)[0] - px) ** 2 + (_center(t)[1] - py) ** 2)


@dataclass(frozen=True)
class RoleRules:
    uniform: UniformProfile | None = None
    standing_aspect: float = DEFAULT_STANDING_ASPECT
    standing_table_ratio: float = DEFAULT_STANDING_TABLE_RATIO

    @classmethod
    def from_dict(cls, raw: dict | None) -> "RoleRules":
        raw = raw or {}
        uniform = raw.get("uniform")
        return cls(
            UniformProfile.from_dict(uniform) if uniform else None,
            float(raw.get("standing_aspect", DEFAULT_STANDING_ASPECT)),
            float(raw.get("standing_table_ratio", DEFAULT_STANDING_TABLE_RATIO)),
        )

    def classify(
        self,
        person: list[float],
        tables: list[list[float]],
        torso_rgb: tuple[float, float, float] | None = None,
    ) -> tuple[str, str]:
        """Devuelve (rol, motivo) con rol "waiter" o "customer"."""
        if self.uniform is not None:
            # Con uniforme calibrado manda el color: así un cliente que se levanta
            # o llega a la mesa no reinicia el temporizador como si fuera mesero.
            if torso_rgb is not None and self.uniform.matches(torso_rgb):
                return "waiter", "uniform"
            return "customer", "no_uniform"
        width = max(1.0, person[2] - person[0])
        height = max(1.0, person[3] - person[1])
        table = nearest_table(person, tables)
        if table is not None:
            table_height = max(1.0, table[3] - table[1])
            if height / table_height >= self.standing_table_ratio:
                return "waiter", "standing"
            # Junto a una mesa, una caja baja es una persona sentada aunque sea delgada.
            if height / table_height < self.standing_table_ratio * 0.75:
                return "customer", "seated"
        if height / width >= self.standing_aspect:
            return "waiter", "standing"
        return "customer", "seated"
