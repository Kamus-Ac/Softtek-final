"""Simula una mesa desatendida contra la API real, sin cámara ni modelos.

Recorre la misma ruta que `live.py --mesas` después de la detección: roles por
postura (puntos del cuerpo como los de Keypoint R-CNN), presencia por zona de
Gestión, temporizador, cola persistente de eventos, `/vision/ingest` y
`/vision/tables-state`. Sirve para ensayar la demo y como prueba reproducible.

Guion para la primera mesa con zona en Gestión:
  1. Llega un cliente y se sienta  → la mesa se ocupa.
  2. Pasa el umbral sin staff      → alerta "mesa desatendida" a meseros y gerencia.
  3. Llega un mesero de pie        → la alerta se cierra.

Uso (token de dispositivo en BETA_VISION_TOKEN; usa un umbral corto en Gestión,
por ejemplo 15-30 s):
  python services/vision/simular_alerta.py --api http://127.0.0.1:3150 --restaurant demo
  python services/vision/simular_alerta.py ... --tiempo-real   # a velocidad real, para verlo en Gestión
"""

import argparse
import json
import os
import sys
import tempfile
import time
from pathlib import Path
from uuid import uuid4

from bridge import BetaClient, BridgeError, Outbox
from mesas_vivo import OccupancyWorker
from ocupacion import PersonObservation, RestaurantMonitor, iso_time, zones_from_config
from roles import RoleRules

FRAME_W, FRAME_H = 1280, 720


def body(x: float, shoulder_y: float, hip_y: float, knee_y: float | None) -> list[list[float]]:
    """17 puntos COCO de una persona sintética (hombros, caderas y rodillas)."""
    points = [[x, shoulder_y - 60, 0.9] for _ in range(17)]
    for i in (5, 6):
        points[i] = [x + (i - 5.5) * 40, shoulder_y, 0.9]
    for i in (11, 12):
        points[i] = [x + (i - 11.5) * 30, hip_y, 0.9]
    for i in (13, 14, 15, 16):
        points[i] = [x, 0.0, 0.0]
    if knee_y is not None:
        for i in (13, 14):
            points[i] = [x + 35, knee_y, 0.9]
    return points


class ScriptedAnalyzer:
    """Sustituye a Detectron2: devuelve las personas del guion para el cuadro actual."""

    def __init__(self, zones, rules: RoleRules) -> None:
        self.zones = zones
        self.rules = rules
        self.people: list[dict] = []

    def analyze(self, _rgb):
        observations, details = [], []
        for idx, person in enumerate(self.people):
            role, reason = self.rules.classify(person["box"], [], keypoints=person["keypoints"])
            observations.append(PersonObservation(idx, role, person["center"]))
            details.append({"box": person["box"], "role": role, "reason": reason, "score": 1.0})
        return observations, details, []


def seated_customer(zone) -> dict:
    xs = [p[0] for p in zone.polygon]
    ys = [p[1] for p in zone.polygon]
    cx, cy = sum(xs) / len(xs), sum(ys) / len(ys)
    return {
        "box": [cx - 60, cy - 90, cx + 60, cy + 40],
        "keypoints": body(cx, cy - 60, cy + 20, cy + 30),
        "center": (cx, cy),
    }


def standing_waiter(zone) -> dict:
    xs = [p[0] for p in zone.polygon]
    ys = [p[1] for p in zone.polygon]
    cx, cy = sum(xs) / len(xs), sum(ys) / len(ys)
    return {
        "box": [cx - 10, cy - 200, cx + 70, cy + 60],
        "keypoints": body(cx + 30, cy - 150, cy - 40, cy + 60),
        "center": (cx, cy),
    }


def run(
    client: BetaClient,
    outbox: Outbox,
    *,
    real_time: bool = False,
    step: float = 5.0,
    occupy_after: float = 10.0,
    log=print,
) -> dict:
    config = client.config()
    zones = zones_from_config(config, FRAME_W, FRAME_H)
    if not zones:
        raise ValueError("Dibuja la zona de al menos una mesa en Gestión > Visión y zonas")
    zone = zones[0]
    busy = [t for t in config["tables"] if t["id"] == zone.table_id and t["status"] != "free"]
    if busy:
        raise ValueError(f"{zone.label} ya está ocupada en Gestión; libérala o usa otra mesa")
    threshold = float(config["thresholdSeconds"])
    monitor = RestaurantMonitor(zones, threshold_sec=threshold, occupy_after_sec=occupy_after)
    analyzer = ScriptedAnalyzer(zones, RoleRules())
    worker = OccupancyWorker(
        analyzer,
        monitor,
        every=0,
        client=client,
        outbox=outbox,
        analysis_id=str(uuid4()),
        log=log,
        decode=lambda _jpeg: None,
        render_images=False,
    )

    seated = threshold + occupy_after + step  # hasta que salta la alerta
    total = seated + 2 * step
    start = time.time() - (0 if real_time else total + 5)

    class Frame:
        def __init__(self, seq: int, at: float) -> None:
            self.seq, self.captured_at, self.jpeg = seq, iso_time(at), b""

    seq, offset = 0, 0.0
    log(
        f"Simulando en {zone.label} (umbral {threshold:.0f} s, {'tiempo real' if real_time else 'acelerado'})"
    )
    while offset <= total:
        analyzer.people = [seated_customer(zone)]
        if offset > seated:
            analyzer.people.append(standing_waiter(zone))
        if real_time:
            time.sleep(max(0.0, start + offset - time.time()))
        worker.submit(Frame(seq, start + offset), block=True)
        state = monitor.snapshot()["tables"][0]
        log(
            f"t={offset:5.0f} s  {zone.label}: {state['state']}, {state['secondsSinceService']:.0f} s sin atención"
        )
        seq += 1
        offset += step
    worker.close()
    return {"table": zone.table_id, "stats": worker.stats, "snapshot": monitor.snapshot()}


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--api", default="http://127.0.0.1:3150")
    parser.add_argument("--restaurant", default="demo")
    parser.add_argument("--token-env", default="BETA_VISION_TOKEN")
    parser.add_argument(
        "--tiempo-real", action="store_true", help="Avanzar a velocidad real para verlo en Gestión"
    )
    parser.add_argument("--paso", type=float, default=5.0, help="Segundos entre análisis simulados")
    args = parser.parse_args()
    try:
        client = BetaClient(args.api, os.environ.get(args.token_env, ""), args.restaurant)
        with tempfile.TemporaryDirectory() as tmp:
            outbox = Outbox(Path(tmp) / "simulacion.sqlite")
            try:
                result = run(client, outbox, real_time=args.tiempo_real, step=args.paso)
            finally:
                outbox.close()
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except (BridgeError, ValueError, OSError) as error:
        parser.exit(1, f"Error: {error}\n")


if __name__ == "__main__":
    sys.exit(main())
