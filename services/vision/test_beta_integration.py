"""Integración Python → HTTP → API/SQLite real, sin cargar modelos de IA.

Activar con VISION_BETA_INTEGRATION=1 después de npm ci en beta/services/api.
"""
import json
import os
import queue
import shutil
import subprocess
import tempfile
import threading
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.request import Request, urlopen
from uuid import uuid4

from bridge import BetaClient, BridgeError, Outbox, tracked_event
from mesa import MonitorMesa


@unittest.skipUnless(os.environ.get("VISION_BETA_INTEGRATION") == "1", "Activar VISION_BETA_INTEGRATION=1 para probar contra Node")
class BetaIntegrationTest(unittest.TestCase):
    def test_monitor_to_outbox_to_real_api(self):
        node = shutil.which("node")
        self.assertIsNotNone(node, "Requiere Node >=24")
        root = Path(__file__).resolve().parents[2]
        script = """
import { createApplication } from './beta/services/api/src/server.js';
import { openDatabase } from './beta/services/api/src/db.js';
const app = createApplication({db: openDatabase(':memory:')});
app.server.listen(0, '127.0.0.1', () => console.log('http://127.0.0.1:' + app.server.address().port));
process.on('SIGTERM', () => app.close().then(() => process.exit(0)));
"""
        process = subprocess.Popen([node, "--input-type=module", "-e", script], cwd=root,
                                   stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        try:
            ready = queue.Queue()
            threading.Thread(target=lambda: ready.put(process.stdout.readline().strip()), daemon=True).start()
            api = ready.get(timeout=10)
            self.assertTrue(api.startswith("http://127.0.0.1:"), "La API no inició; instala dependencias en beta/services/api")
            login = Request(api + "/api/auth/login", data=json.dumps({"email": "admin@demo.local", "password": "demo1234"}).encode(), headers={"Content-Type": "application/json"})
            with urlopen(login, timeout=5) as response:
                session = json.load(response)
            manager = BetaClient(api, session["accessToken"], "demo")
            device = manager.request(manager.base + "/devices", "POST", {"name": "Prueba automatizada Python"})
            client = BetaClient(api, device["token"], "demo")
            self.assertEqual(client.config()["restaurantId"], "demo")
            monitor = MonitorMesa("demo", "t2", fps=5, umbral_seg=90)
            monitor.observar(0, True, False)
            opening = monitor.observar(450, True, False)
            closing = monitor.observar(500, True, True)
            # Observaciones sintéticas de una prueba: NO ejecuta SAM ni evalúa precisión de IA.
            analysis_id = str(uuid4())
            start = (datetime.now(timezone.utc) - timedelta(seconds=120)).isoformat()
            events = [tracked_event(e, restaurant_id="demo", fps=5, analysis_id=analysis_id, started_at=start) for e in (opening, closing)]
            with tempfile.TemporaryDirectory() as directory:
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


if __name__ == "__main__":
    unittest.main()
