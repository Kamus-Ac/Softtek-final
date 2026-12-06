"""Integración Python → HTTP → API FastAPI/SQLite real, sin cargar modelos de IA.

Activar con VISION_BETA_INTEGRATION=1 después de uv sync --project services.
"""

import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen
from uuid import uuid4

from bridge import BetaClient, BridgeError, Outbox, tracked_event
from capture import DEFAULT_SAMPLE_DIR, SampleFrameSource
from live import AuthFatalError, LivePublisher, run_live_session
from mesa import MonitorMesa


def _free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def _wait_ready(api_url, timeout=15):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with urlopen(api_url + "/health", timeout=2) as resp:
                if resp.status == 200:
                    return
        except (URLError, OSError):
            time.sleep(0.2)
    raise RuntimeError("La API FastAPI no respondió a tiempo en " + api_url)


@unittest.skipUnless(
    os.environ.get("VISION_BETA_INTEGRATION") == "1",
    "Activar VISION_BETA_INTEGRATION=1 para probar contra FastAPI",
)
class BetaIntegrationTest(unittest.TestCase):
    def test_monitor_to_outbox_to_real_api(self):
        root = Path(__file__).resolve().parents[2]
        services_dir = root / "services"
        venv_python = services_dir / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
        python_bin = str(venv_python) if venv_python.is_file() else sys.executable
        port = _free_port()
        api = f"http://127.0.0.1:{port}"
        with tempfile.TemporaryDirectory() as directory:
            db_path = Path(directory) / "vision-integration.sqlite"
            env = {
                **os.environ,
                "DATABASE_URL": "sqlite:///" + db_path.as_posix(),
                "ENVIRONMENT": "test",
                "PYTHONPATH": str(services_dir / "src"),
            }
            subprocess.run(
                [python_bin, "-m", "restaurant_backend.cli", "migrate"], cwd=services_dir, env=env, check=True
            )
            subprocess.run(
                [python_bin, "-m", "restaurant_backend.cli", "seed-demo"],
                cwd=services_dir,
                env=env,
                check=True,
            )
            process = subprocess.Popen(
                [python_bin, "-m", "restaurant_backend.cli", "serve", "--port", str(port)],
                cwd=services_dir,
                env=env,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
                text=True,
            )
            try:
                _wait_ready(api)
                login = Request(
                    api + "/api/auth/login",
                    data=json.dumps({"email": "admin@demo.local", "password": "demo1234"}).encode(),
                    headers={"Content-Type": "application/json"},
                )
                with urlopen(login, timeout=5) as response:
                    session = json.load(response)
                manager = BetaClient(api, session["accessToken"], "demo")
                device = manager.request(
                    manager.base + "/devices", "POST", {"name": "Prueba automatizada Python"}
                )
                client = BetaClient(api, device["token"], "demo")
                self.assertEqual(client.config()["restaurantId"], "demo")
                monitor = MonitorMesa("demo", "t2", fps=5, umbral_seg=90)
                monitor.observar(0, True, False)
                opening = monitor.observar(450, True, False)
                closing = monitor.observar(500, True, True)
                # Observaciones sintéticas de una prueba: NO ejecuta SAM ni evalúa precisión de IA.
                analysis_id = str(uuid4())
                start = (datetime.now(timezone.utc) - timedelta(seconds=120)).isoformat()
                events = [
                    tracked_event(e, restaurant_id="demo", fps=5, analysis_id=analysis_id, started_at=start)
                    for e in (opening, closing)
                ]
                box = Outbox(Path(directory) / "q.sqlite")
                try:
                    for event in events:
                        box.enqueue(client, event)
                    self.assertEqual(box.flush(client), 2)
                    self.assertEqual(box.pending(client), [])
                    box.enqueue(client, events[0])
                    self.assertEqual(box.flush(client), 1)  # replay ya confirmado
                finally:
                    box.close()
                alerts = manager.request("/api/restaurants/demo/vision-events")
                self.assertEqual(len(alerts), 2)
                self.assertTrue(all(e["acknowledgedAt"] for e in alerts))
                table = next(t for t in manager.request("/api/restaurants/demo/tables") if t["id"] == "t2")
                self.assertEqual(table["status"], "occupied")
                manager.request(manager.base + "/devices/" + device["id"], "DELETE")
                with self.assertRaises(BridgeError):
                    client.config()
            finally:
                process.terminate()
                try:
                    process.communicate(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.communicate(timeout=5)

    def test_live_publisher_end_to_end_against_real_fastapi(self):
        root = Path(__file__).resolve().parents[2]
        services_dir = root / "services"
        venv_python = services_dir / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
        python_bin = str(venv_python) if venv_python.is_file() else sys.executable
        port = _free_port()
        api = f"http://127.0.0.1:{port}"
        with tempfile.TemporaryDirectory() as directory:
            db_path = Path(directory) / "vision-live-integration.sqlite"
            env = {
                **os.environ,
                "DATABASE_URL": "sqlite:///" + db_path.as_posix(),
                "ENVIRONMENT": "test",
                "PYTHONPATH": str(services_dir / "src"),
            }
            subprocess.run(
                [python_bin, "-m", "restaurant_backend.cli", "migrate"],
                cwd=services_dir,
                env=env,
                check=True,
            )
            subprocess.run(
                [python_bin, "-m", "restaurant_backend.cli", "seed-demo"],
                cwd=services_dir,
                env=env,
                check=True,
            )
            process = subprocess.Popen(
                [python_bin, "-m", "restaurant_backend.cli", "serve", "--port", str(port)],
                cwd=services_dir,
                env=env,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
                text=True,
            )
            try:
                _wait_ready(api)
                login = Request(
                    api + "/api/auth/login",
                    data=json.dumps({"email": "admin@demo.local", "password": "demo1234"}).encode(),
                    headers={"Content-Type": "application/json"},
                )
                with urlopen(login, timeout=5) as response:
                    session = json.load(response)
                manager = BetaClient(api, session["accessToken"], "demo")
                device = manager.request(manager.base + "/devices", "POST", {"name": "Camara Prueba Live"})

                # Antes de publicar: GET /vision/live debe devolver offline
                before = manager.request(manager.base + "/live")
                self.assertEqual(before["status"], "offline")

                # Publicar 3 cuadros de simulacion.1 a 4 FPS usando el productor real
                src = SampleFrameSource(DEFAULT_SAMPLE_DIR, fps=4.0, loop=False)
                pub = LivePublisher(api, device["token"], "demo")
                stats = run_live_session(src, pub, fps=4.0, max_frames=3)
                self.assertEqual(stats["captured"], 3)
                self.assertEqual(stats["published"], 3)

                # Consumir desde sesión de Gestión -> status live con metadatos completos
                live_req = Request(
                    api + manager.base + "/live",
                    headers={"Authorization": "Bearer " + session["accessToken"]},
                )
                with urlopen(live_req, timeout=5) as response:
                    live = json.load(response)
                self.assertEqual(live["status"], "live")
                frame = live["frame"]
                self.assertEqual(frame["source"], "sample")
                self.assertEqual(frame["cameraId"], device["id"])
                self.assertEqual(frame["restaurantId"], "demo")
                self.assertEqual(frame["frameSeq"], 2)
                self.assertEqual(frame["analysisStatus"], "disabled")
                self.assertIn("prueba", frame["sourceLabel"].lower())
                self.assertTrue(len(frame["jpeg"]) > 1000)

                # Revocar dispositivo -> el siguiente POST falla con AuthFatalError (401)
                manager.request(manager.base + "/devices/" + device["id"], "DELETE")
                next_frame = src.next_frame()
                self.assertIsNotNone(next_frame)
                with self.assertRaises(AuthFatalError):
                    pub.publish(next_frame)
            finally:
                process.terminate()
                try:
                    process.communicate(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.communicate(timeout=5)


if __name__ == "__main__":
    unittest.main()
