import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError

from bridge import BetaClient, BridgeError, NoRedirect, Outbox, api_url, export_calibration, tracked_event

ANALYSIS = "10000000-0000-4000-8000-000000000001"
START = "2026-12-01T12:00:00Z"


def monitor_event(**changes):
    return {
        "tipo": "mesa_desatendida",
        "restaurant_id": "demo",
        "mesa_id": "t2",
        "cuadro": 450,
        "desde": 0,
        "duracion_seg": 90,
        "severidad": "aviso",
        **changes,
    }


def convert(event=None):
    return tracked_event(
        event or monitor_event(), restaurant_id="demo", fps=5, analysis_id=ANALYSIS, started_at=START
    )


class FakeClient:
    api = "http://127.0.0.1:3150"
    restaurant_id = "demo"
    base = "/api/restaurants/demo/vision"

    def __init__(self):
        self.sent = []
        self.failure = None

    def request(self, path, method, body):
        if self.failure:
            raise self.failure
        self.sent.append(body)
        return {"eventId": body["eventId"], "applied": True, "duplicate": False}


class BridgeTests(unittest.TestCase):
    def test_conversion_preserves_timeline_and_stable_event_id(self):
        event = convert()
        self.assertEqual(event, convert())
        self.assertEqual(event["occurredAt"], "2026-12-01T12:01:30.000Z")
        self.assertEqual(event["tableId"], "t2")
        self.assertEqual(event["payload"], {"inference": True, "frameIndex": 450, "secondsSinceService": 90})
        self.assertNotIn("video", event)
        self.assertNotIn("restaurant_id", event)

    def test_attendance_and_empty_table_have_different_meaning(self):
        for reason, expected in (("mesero_presente", "waiter_present"), ("mesa_libre", "table_empty")):
            event = convert(monitor_event(tipo="mesa_desatendida_cerrada", motivo=reason))
            self.assertEqual(event["eventType"], "table_attended")
            self.assertEqual(event["payload"]["reason"], expected)
            self.assertNotEqual(event["eventId"], convert()["eventId"])

    def test_bad_monitor_data_is_rejected(self):
        for change in (
            {"restaurant_id": "otro"},
            {"tipo": "other"},
            {"cuadro": -1},
            {"cuadro": True},
            {"duracion_seg": float("nan")},
            {"duracion_seg": -1},
            {"desde": 3},
            {"mesa_id": ""},
            {"tipo": "mesa_desatendida_cerrada", "motivo": "unknown"},
        ):
            with self.subTest(change=change), self.assertRaises(ValueError):
                convert(monitor_event(**change))
        for fps in (0, -1, float("inf")):
            with self.assertRaises(ValueError):
                tracked_event(
                    monitor_event(), restaurant_id="demo", fps=fps, analysis_id=ANALYSIS, started_at=START
                )
        with self.assertRaises(ValueError):
            tracked_event(
                monitor_event(),
                restaurant_id="demo",
                fps=5,
                analysis_id=ANALYSIS,
                started_at="2026-12-01T12:00:00",
            )

    def test_timezone_is_converted_to_utc(self):
        event = tracked_event(
            monitor_event(),
            restaurant_id="demo",
            fps=5,
            analysis_id=ANALYSIS,
            started_at="2026-12-01T06:00:00-06:00",
        )
        self.assertEqual(event, convert())

    def test_outbox_survives_restart_and_preserves_order(self):
        client = FakeClient()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "outbox.sqlite"
            box = Outbox(path)
            opened = convert()
            closed = convert(
                monitor_event(
                    tipo="mesa_desatendida_cerrada", motivo="mesero_presente", cuadro=500, duracion_seg=100
                )
            )
            box.enqueue(client, opened)
            box.enqueue(client, opened)
            box.enqueue(client, closed)
            self.assertEqual(len(box.pending(client)), 2)
            box.close()
            box = Outbox(path)
            client.failure = BridgeError("API caída")
            with self.assertRaises(BridgeError):
                box.flush(client)
            self.assertEqual(len(box.pending(client)), 2)
            client.failure = None
            self.assertEqual(box.flush(client), 2)
            self.assertEqual(client.sent, [opened, closed])
            self.assertEqual(box.pending(client), [])
            box.close()

    def test_outbox_rejects_changed_payload_and_scopes_api_and_restaurant(self):
        with tempfile.TemporaryDirectory() as directory:
            box = Outbox(Path(directory) / "q.sqlite")
            try:
                client = FakeClient()
                event = convert()
                box.enqueue(client, event)
                with self.assertRaises(ValueError):
                    box.enqueue(client, {**event, "payload": {**event["payload"], "secondsSinceService": 91}})
                other = FakeClient()
                other.restaurant_id = "other"
                self.assertEqual(box.pending(other), [])
                other.restaurant_id = "demo"
                other.api = "https://other.example"
                self.assertEqual(box.pending(other), [])
            finally:
                box.close()

    def test_outbox_does_not_delete_unconfirmed_events(self):
        with tempfile.TemporaryDirectory() as directory:
            box = Outbox(Path(directory) / "q.sqlite")
            try:
                client = FakeClient()
                box.enqueue(client, convert())
                with patch.object(
                    client,
                    "request",
                    return_value={"eventId": "different", "applied": True, "duplicate": False},
                ):
                    with self.assertRaises(BridgeError):
                        box.flush(client)
                self.assertEqual(len(box.pending(client)), 1)
            finally:
                box.close()

    def test_transport_retries_connection_and_server_errors(self):
        client = BetaClient("http://127.0.0.1:3150", "secret", "demo", timeout=0.1)
        with (
            patch.object(client.opener, "open", side_effect=URLError("offline")) as open_mock,
            patch("bridge.time.sleep"),
        ):
            with self.assertRaises(BridgeError):
                client.config()
            self.assertEqual(open_mock.call_count, 3)
        for status in (429, 500, 502, 503, 504):
            with (
                patch.object(
                    client.opener, "open", side_effect=HTTPError(client.api, status, "failed", {}, None)
                ) as open_mock,
                patch("bridge.time.sleep"),
            ):
                with self.assertRaises(BridgeError):
                    client.config()
                self.assertEqual(open_mock.call_count, 3)

    def test_transport_does_not_retry_permanent_failures_or_expose_token(self):
        client = BetaClient("http://127.0.0.1:3150", "supersecret", "demo")
        for status in (400, 401, 403, 404, 409):
            with patch.object(
                client.opener, "open", side_effect=HTTPError(client.api, status, "supersecret", {}, None)
            ) as open_mock:
                with self.assertRaises(BridgeError) as error:
                    client.config()
                self.assertNotIn("supersecret", str(error.exception))
                self.assertEqual(open_mock.call_count, 1)

    def test_no_redirect_and_https_required_for_remote_api(self):
        for url in (
            "http://example.com",
            "https://user:pass@example.com",
            "https://example.com/api",
            "https://example.com?token=x",
            "file:///tmp/test",
            "http://localhost:3150/#x",
        ):
            with self.assertRaises(ValueError):
                api_url(url)
        self.assertEqual(api_url("https://api.example.com/"), "https://api.example.com")
        with self.assertRaises(BridgeError):
            NoRedirect().redirect_request(None, None, 302, "", {}, "https://other.example")
        with self.assertRaises(ValueError):
            BetaClient("http://localhost:3150", "", "demo")

    def test_export_normalized_zone_preserves_manual_annotations(self):
        config = {
            "restaurantId": "demo",
            "thresholdSeconds": 90,
            "tables": [{"id": "t2"}],
            "zones": [{"tableId": "t2", "points": [[0, 0], [1, 0], [1, 1]]}],
        }
        template = {"fps": 5, "cliente": {"id": 1}, "mesero": {"id": 2}, "zona": [], "mesa_id": "mesa-1"}
        exported = export_calibration(config, template, "t2", 640, 480)
        self.assertEqual(exported["zona"], [[0, 0], [639, 0], [639, 479]])
        self.assertEqual(exported["umbral_seg"], 90)
        self.assertEqual(exported["cliente"], template["cliente"])
        self.assertEqual(template["mesa_id"], "mesa-1")
        with self.assertRaises(ValueError):
            export_calibration(config, template, "other", 640, 480)
        with self.assertRaises(ValueError):
            export_calibration(config, template, "t2", 0, 480)


if __name__ == "__main__":
    unittest.main()


class OutboxThreadTests(unittest.TestCase):
    def test_outbox_created_in_one_thread_is_usable_from_another(self):
        import tempfile
        import threading

        from bridge import Outbox

        class Client:
            api, restaurant_id, base = "http://127.0.0.1:3150", "demo", "/api/restaurants/demo/vision"

            def request(self, path, method="GET", body=None):
                return {"eventId": body["eventId"], "applied": True, "duplicate": False}

        with tempfile.TemporaryDirectory() as tmp:
            box = Outbox(Path(tmp) / "cola.sqlite")  # hilo principal, como live.py
            errors, sent = [], []

            def worker():  # hilo del análisis de mesas
                try:
                    box.enqueue(Client(), {"eventId": "e1"})
                    sent.append(box.flush(Client()))
                except Exception as error:
                    errors.append(error)

            thread = threading.Thread(target=worker)
            thread.start()
            thread.join()
            box.close()
        self.assertEqual(errors, [])
        self.assertEqual(sent, [1])
