"""Pruebas del análisis de mesas sin modelos: Detectron2 y SAM se sustituyen por cajas fijas."""

import base64
import unittest
from uuid import uuid4

from ocupacion import RestaurantMonitor, TableZone, iso_time
from roles import RoleRules, UniformProfile

try:
    import numpy as np
    from detectores import Detection
    from mesas_vivo import FrameAnalyzer, OccupancyWorker, propose_zones, render, torso_color
except ImportError:  # numpy/Pillow no instalados: se omiten estas pruebas
    np = None

W, H = 320, 200
ZONE_A = TableZone("t1", "Mesa 1", [[20, 60], [140, 60], [140, 190], [20, 190]])
ZONE_B = TableZone("t2", "Mesa 2", [[180, 60], [300, 60], [300, 190], [180, 190]])
TABLE_A = [40, 120, 120, 160]
SEATED = [50, 95, 90, 150]  # baja y ancha junto a la mesa
STANDING = [150, 20, 175, 190]  # alta y delgada: de pie


class FakePipeline:
    def __init__(self, detections):
        self.detections = detections

    def run(self, _rgb):
        return self.detections


class FakeClient:
    api = "http://127.0.0.1:3150"
    restaurant_id = "demo"
    base = "/api/restaurants/demo/vision"

    def __init__(self):
        self.calls = []

    def request(self, path, method="GET", body=None):
        self.calls.append((path, method, body))
        if path.endswith("/ingest"):
            return {"eventId": body["eventId"], "duplicate": False, "applied": True, "reason": "applied"}
        return {"ok": True}


class FakeOutbox:
    def __init__(self):
        self.items = []

    def enqueue(self, _client, event):
        self.items.append(event)

    def flush(self, client):
        for item in self.items:
            client.request(client.base + "/ingest", "POST", item)
        sent, self.items = len(self.items), []
        return sent


class Frame:
    def __init__(self, seq, at):
        self.seq = seq
        self.captured_at = iso_time(at)
        self.jpeg = b""


@unittest.skipIf(np is None, "requiere numpy y Pillow")
class AnalyzerTests(unittest.TestCase):
    def setUp(self):
        self.rgb = np.zeros((H, W, 3), dtype=np.uint8)

    def detections(self):
        return [
            Detection("table", TABLE_A, 0.9),
            Detection("person", SEATED, 0.95),
            Detection("person", STANDING, 0.9),
        ]

    def test_roles_by_posture_and_presence_by_zone(self):
        analyzer = FrameAnalyzer(FakePipeline(self.detections()), [ZONE_A, ZONE_B], RoleRules())
        people, details, tables = analyzer.analyze(self.rgb)
        self.assertEqual([d["role"] for d in details], ["customer", "waiter"])
        self.assertEqual(len(tables), 1)
        self.assertGreater(people[0].overlaps["t1"], 0.9)
        self.assertEqual(people[0].overlaps["t2"], 0.0)

    def test_uniform_overrides_posture(self):
        self.rgb[:, :, 2] = 200  # todo azul: el torso de cualquiera parece uniforme azul
        rules = RoleRules(uniform=UniformProfile.from_rgb((0, 0, 200)))
        analyzer = FrameAnalyzer(FakePipeline(self.detections()), [ZONE_A], rules)
        _, details, _ = analyzer.analyze(self.rgb)
        self.assertEqual({d["reason"] for d in details}, {"uniform"})
        self.rgb[:, :, 2] = 0
        self.rgb[:, :, 0] = 200
        _, details, _ = analyzer.analyze(self.rgb)
        self.assertEqual([d["role"] for d in details], ["customer", "customer"])

    def test_torso_color_uses_mask_when_available(self):
        self.rgb[100:130, 55:85] = (10, 200, 10)
        mask = np.zeros((H, W), dtype=bool)
        mask[100:130, 55:85] = True
        self.assertEqual(torso_color(self.rgb, SEATED, mask), (10.0, 200.0, 10.0))

    def test_render_and_proposed_zones(self):
        snapshot = {
            "counts": {"tables": 2, "occupied": 1, "free": 1, "unattended": 1},
            "tables": [
                {"tableId": "t1", "state": "unattended", "secondsSinceService": 905},
                {"tableId": "t2", "state": "free", "secondsSinceService": 0},
            ],
        }
        details = [{"box": SEATED, "role": "customer"}, {"box": STANDING, "role": "waiter"}]
        jpeg = render(self.rgb, [ZONE_A, ZONE_B], snapshot, details, [Detection("table", TABLE_A, 0.9)])
        self.assertTrue(jpeg.startswith(b"\xff\xd8"))
        zones = propose_zones(
            [Detection("table", [200, 100, 260, 140], 0.9), Detection("table", TABLE_A, 0.9)], W, H
        )
        self.assertEqual(len(zones), 2)
        self.assertLess(zones[0][0][0], zones[1][0][0])  # de izquierda a derecha
        self.assertTrue(all(0 <= v <= 1 for zone in zones for point in zone for v in point))


@unittest.skipIf(np is None, "requiere numpy y Pillow")
class WorkerTests(unittest.TestCase):
    def test_worker_sends_events_and_state_and_respects_cadence(self):
        rgb = np.zeros((H, W, 3), dtype=np.uint8)
        seated = [Detection("table", TABLE_A, 0.9), Detection("person", SEATED, 0.95)]
        pipeline = FakePipeline(seated)
        analyzer = FrameAnalyzer(pipeline, [ZONE_A, ZONE_B], RoleRules())
        monitor = RestaurantMonitor([ZONE_A, ZONE_B], threshold_sec=900, occupy_after_sec=10)
        client, outbox = FakeClient(), FakeOutbox()
        ticks = iter(range(0, 10_000, 30))
        worker = OccupancyWorker(
            analyzer,
            monitor,
            every=30,
            client=client,
            outbox=outbox,
            analysis_id=str(uuid4()),
            log=lambda _m: None,
            decode=lambda _jpeg: rgb,
            clock=lambda: next(ticks),
        )
        t0 = 1_765_000_000.0
        for i, offset in enumerate((0, 30, 930, 960)):
            if offset == 960:
                pipeline.detections = [*seated, Detection("person", STANDING, 0.9)]
                # el mesero llega a la zona de la mesa 1
                pipeline.detections[-1] = Detection("person", [60, 0, 85, 170], 0.9)
            self.assertTrue(worker.submit(Frame(i, t0 + offset), block=True))
        ingested = [body["eventType"] for path, _m, body in client.calls if path.endswith("/ingest")]
        self.assertEqual(ingested, ["table_occupied", "table_unattended", "table_attended"])
        states = [body for path, _m, body in client.calls if path.endswith("/tables-state")]
        self.assertEqual(len(states), 4)
        self.assertEqual(states[2]["counts"], {"tables": 2, "occupied": 1, "free": 1, "unattended": 1})
        self.assertTrue(base64.b64decode(states[2]["annotatedJpeg"]).startswith(b"\xff\xd8"))
        self.assertEqual(worker.stats["errors"], 0)

        # Dentro de la misma ventana de 30 s no se analiza otra vez.
        worker.clock = lambda: 90 + 5
        self.assertFalse(worker.submit(Frame(9, t0 + 2000), block=True))

    def test_worker_survives_detector_failure(self):
        class Broken:
            def run(self, _rgb):
                raise RuntimeError("sin pesos")

        analyzer = FrameAnalyzer(Broken(), [ZONE_A], RoleRules())
        worker = OccupancyWorker(
            analyzer,
            RestaurantMonitor([ZONE_A]),
            log=lambda _m: None,
            decode=lambda _jpeg: np.zeros((H, W, 3), dtype=np.uint8),
        )
        self.assertTrue(worker.submit(Frame(0, 1_765_000_000.0), block=True))
        self.assertEqual(worker.stats["errors"], 1)

    def test_worker_follows_start_pause_and_new_zones_from_gestion(self):
        from mesas_vivo import GestionConfig

        class ConfigClient(FakeClient):
            def __init__(self):
                super().__init__()
                self.settings = {
                    "thresholdSeconds": 900,
                    "tables": [{"id": "t1", "label": "Mesa 1"}, {"id": "t2", "label": "Mesa 2"}],
                    "zones": [],
                    "analysisActive": False,
                }

            def config(self):
                return self.settings

        rgb = np.zeros((H, W, 3), dtype=np.uint8)
        client = ConfigClient()
        pipeline = FakePipeline([Detection("person", SEATED, 0.95)])
        ticks = iter(range(0, 10_000, 30))
        logs = []
        worker = OccupancyWorker(
            FrameAnalyzer(pipeline, [], RoleRules()),
            None,
            every=30,
            client=client,
            outbox=FakeOutbox(),
            log=logs.append,
            decode=lambda _jpeg: rgb,
            clock=lambda: next(ticks),
            gestion=GestionConfig(client, {}, log=logs.append),
        )
        t0 = 1_765_000_000.0

        def states():
            return [b for p, _m, b in client.calls if p.endswith("/tables-state")]

        # En pausa: no se analiza ni se publica estado.
        self.assertTrue(worker.submit(Frame(0, t0), block=True))
        self.assertEqual(states(), [])
        self.assertTrue(worker.paused)

        # Gestión marca la zona de la mesa 1 e inicia el análisis, sin reiniciar.
        zone = [[x / W, y / H] for x, y in ZONE_A.polygon]
        client.settings = {
            **client.settings,
            "zones": [{"tableId": "t1", "points": zone}],
            "analysisActive": True,
        }
        self.assertTrue(worker.submit(Frame(1, t0 + 30), block=True))
        self.assertEqual([t["tableId"] for t in states()[-1]["tables"]], ["t1"])
        # La persona que ya estaba sentada cuenta desde el primer análisis.
        self.assertEqual(states()[-1]["tables"][0]["state"], "occupied")
        self.assertEqual(states()[-1]["counts"]["occupied"], 1)

        # Se agrega la mesa 2; un cambio de estado de mesa no reinicia los tiempos.
        zone_b = [[x / W, y / H] for x, y in ZONE_B.polygon]
        client.settings = {
            **client.settings,
            "zones": [{"tableId": "t1", "points": zone}, {"tableId": "t2", "points": zone_b}],
        }
        self.assertTrue(worker.submit(Frame(2, t0 + 60), block=True))
        self.assertEqual([t["tableId"] for t in states()[-1]["tables"]], ["t1", "t2"])
        monitor = worker.monitor
        client.settings = {
            **client.settings,
            "tables": [
                {"id": "t1", "label": "Mesa 1", "status": "occupied"},
                {"id": "t2", "label": "Mesa 2"},
            ],
        }
        self.assertTrue(worker.submit(Frame(3, t0 + 90), block=True))
        self.assertIs(worker.monitor, monitor)

        # Pausa otra vez.
        client.settings = {**client.settings, "analysisActive": False}
        published = len(states())
        self.assertTrue(worker.submit(Frame(4, t0 + 120), block=True))
        self.assertEqual(len(states()), published)
        self.assertEqual(worker.stats["errors"], 0)


class TableFilterTests(unittest.TestCase):
    def test_drops_huge_and_containing_tables(self):
        from detectores import Detection, filter_tables

        small_a = Detection("table", [10, 100, 60, 130], 0.9)
        small_b = Detection("table", [200, 100, 260, 140], 0.8)
        cluster = Detection("table", [5, 95, 70, 135], 0.5)  # contiene a small_a
        huge = Detection("table", [0, 0, 300, 190], 0.6)  # 89 % del cuadro
        person = Detection("person", [0, 0, 300, 190], 0.9)
        kept = filter_tables([huge, cluster, small_a, small_b, person], W, H, max_fraction=0.2)
        tables = [d for d in kept if d.kind == "table"]
        self.assertEqual(sorted(d.box[0] for d in tables), [10, 200])
        self.assertIn(person, kept)


def pose(shoulder_y, hip_y, knee_y=None, ankle_y=None, x=100.0, score=0.9):
    """17 puntos COCO: solo importan hombros (5, 6), caderas (11, 12), rodillas (13, 14)."""
    points = [[x, 0.0, 0.0] for _ in range(17)]
    for i in (0, 1, 2, 3, 4):
        points[i] = [x, shoulder_y - 40, score]
    for i in (5, 6):
        points[i] = [x + (i - 5.5) * 30, shoulder_y, score]
    for i in (11, 12):
        points[i] = [x + (i - 11.5) * 20, hip_y, score]
    if knee_y is not None:
        for i in (13, 14):
            points[i] = [x + 25, knee_y, score]
    if ankle_y is not None:
        for i in (15, 16):
            points[i] = [x, ankle_y, score]
    return points


class PoseTests(unittest.TestCase):
    def test_posture_from_thigh_angle(self):
        from roles import posture_from_keypoints

        self.assertEqual(posture_from_keypoints(pose(100, 200, knee_y=300, ankle_y=400)), "standing")
        self.assertEqual(posture_from_keypoints(pose(100, 200, knee_y=215)), "seated")
        self.assertEqual(posture_from_keypoints(pose(100, 200)), "seated")  # la mesa tapa las piernas
        self.assertIsNone(posture_from_keypoints(pose(100, 200, knee_y=260)))  # ambiguo
        close_up = pose(100, 200)
        for i in (11, 12):
            close_up[i][2] = 0.05  # cadera fuera de cuadro: webcam muy cerca
        self.assertIsNone(posture_from_keypoints(close_up))

    def test_keypoints_drive_roles_and_doubt_counts_as_customer(self):
        rules = RoleRules()
        tall_box = [0, 0, 40, 400]  # la caja sola diría "de pie"
        standing = rules.classify(tall_box, [], keypoints=pose(100, 200, knee_y=300))
        seated = rules.classify(tall_box, [], keypoints=pose(100, 200, knee_y=210))
        close_up = pose(100, 200)
        for i in (11, 12):
            close_up[i][2] = 0.0
        self.assertEqual(standing, ("waiter", "standing_pose"))
        self.assertEqual(seated, ("customer", "seated_pose"))
        self.assertEqual(rules.classify(tall_box, [], keypoints=close_up), ("customer", "uncertain_pose"))

    def test_torso_from_keypoints(self):
        from roles import torso_from_keypoints

        self.assertEqual(torso_from_keypoints(pose(100, 200)), [85.0, 100.0, 115.0, 200.0])


class PeopleFilterTests(unittest.TestCase):
    def test_drops_printed_face_tiny_and_bodiless_people(self):
        from detectores import Detection, filter_people

        person = Detection("person", [50, 20, 250, 200], 0.95, keypoints=pose(60, 180))
        shirt_face = Detection("person", [120, 90, 170, 150], 0.7)  # dentro del torso
        tiny = Detection("person", [290, 100, 296, 110], 0.8)
        no_body = pose(60, 180)
        for i in (5, 6, 11, 12):
            no_body[i][2] = 0.1
        poster = Detection("person", [260, 20, 318, 120], 0.8, keypoints=no_body)
        table = Detection("table", [0, 150, 100, 199], 0.9)
        kept = filter_people([person, shirt_face, tiny, poster, table], W, H)
        self.assertEqual(kept, [table, person])


class RoleRuleTests(unittest.TestCase):
    def test_posture_without_tables_uses_aspect(self):
        rules = RoleRules()
        self.assertEqual(rules.classify([0, 0, 40, 120], []), ("waiter", "standing"))
        self.assertEqual(rules.classify([0, 0, 60, 70], []), ("customer", "seated"))

    def test_uniform_profile_round_trip_and_gray_tolerance(self):
        black = UniformProfile.from_rgb((20, 20, 25))
        self.assertTrue(black.matches((30, 28, 30)))
        self.assertFalse(black.matches((220, 220, 220)))
        again = UniformProfile.from_dict(black.to_dict())
        self.assertTrue(again.matches((25, 25, 25)))


if __name__ == "__main__":
    unittest.main()


class PersonBackendTests(unittest.TestCase):
    def test_d2_keypoint_logits_use_detectron2_visibility_cut(self):
        from detectores import _d2_visibility

        # Hombro visible con logit 0.16 (antes se descartaba con el corte 0.3) y cadera oculta.
        self.assertEqual(_d2_visibility([[1, 2, 0.16], [3, 4, 0.01]]), [[1, 2, 1.0], [3, 4, 0.0]])

    def test_auto_prefers_rtmo_only_with_weights(self):
        from types import SimpleNamespace

        from mesas_vivo import person_backend

        self.assertEqual(person_backend(SimpleNamespace(personas="auto", rtmo_pesos="rtmo.onnx")), "rtmo")
        self.assertEqual(person_backend(SimpleNamespace(personas="auto", rtmo_pesos=None)), "pose")
        self.assertEqual(person_backend(SimpleNamespace(personas="pose", rtmo_pesos="rtmo.onnx")), "pose")


try:
    import cv2
except ImportError:
    cv2 = None


class FakeRtmoNet:
    """Devuelve una persona en coordenadas del lienzo de 640 × 640."""

    def __init__(self, dets, keypoints):
        self.dets, self.keypoints, self.blob = dets, keypoints, None

    def setInput(self, blob):
        self.blob = blob

    def forward(self, _names):
        return self.dets, self.keypoints


@unittest.skipIf(np is None or cv2 is None, "requiere numpy y OpenCV")
class RtmoDetectorTests(unittest.TestCase):
    def test_letterbox_maps_boxes_and_keypoints_back_to_frame(self):
        from detectores import RtmoPersonDetector

        # Cuadro 320 × 200 → escala 2: el lienzo tiene la imagen arriba a la izquierda.
        keypoints = np.zeros((1, 1, 17, 3), np.float32)
        keypoints[0, 0, :, :] = [100, 120, 0.9]
        dets = np.array([[[40, 60, 120, 380, 0.88], [0, 0, 10, 10, 0.1]]], np.float32)
        net = FakeRtmoNet(dets, np.concatenate([keypoints, keypoints], axis=1))
        detector = RtmoPersonDetector(weights="rtmo.onnx")
        detector._ensure = lambda: net
        found = detector.detect(np.zeros((H, W, 3), np.uint8))
        self.assertEqual(net.blob.shape, (1, 3, 640, 640))
        self.assertEqual(float(net.blob[0, 0, 639, 639]), 114.0)  # relleno
        self.assertEqual(len(found), 1)  # la de score 0.1 se descarta
        self.assertEqual(found[0].box, [20.0, 30.0, 60.0, 190.0])
        self.assertEqual(found[0].keypoints[0], [50.0, 60.0, 0.8999999761581421])
