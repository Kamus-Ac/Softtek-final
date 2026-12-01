from dataclasses import dataclass

from restaurant_backend.core.errors import require


@dataclass(frozen=True)
class Observation:
    guests: int
    waiter_present: bool
    dish_delivered: bool
    seconds_since_service: float


def evaluate(observation: Observation, threshold: int):
    require(observation.guests >= 0 and observation.seconds_since_service >= 0, "Observación inválida")
    attended = observation.waiter_present or observation.dish_delivered
    return {
        "unattended": observation.guests > 0
        and not attended
        and observation.seconds_since_service >= threshold,
        "attended": attended,
    }


def validate_polygon(points):
    require(len(set(points)) == len(points), "Los vértices no pueden repetirse")
    area = sum(
        points[i][0] * points[(i + 1) % len(points)][1] - points[(i + 1) % len(points)][0] * points[i][1]
        for i in range(len(points))
    )
    require(abs(area) > 1e-6, "La zona debe tener área positiva")

    def orientation(a, b, c):
        return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

    for i in range(len(points)):
        for j in range(i + 2, len(points)):
            if (j + 1) % len(points) == i:
                continue
            a, b, c, d = points[i], points[(i + 1) % len(points)], points[j], points[(j + 1) % len(points)]
            require(
                not (
                    orientation(a, b, c) * orientation(a, b, d) < 0
                    and orientation(c, d, a) * orientation(c, d, b) < 0
                ),
                "La zona no puede cruzarse",
            )
