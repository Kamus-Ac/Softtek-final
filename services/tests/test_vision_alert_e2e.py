"""Prueba de punta a punta de la alerta de mesa desatendida, sin cámara ni persona.

Levanta la API real en un puerto local y ejecuta `vision/simular_alerta.py`, que
recorre la misma ruta que `live.py --mesas` tras la detección: roles por postura,
zonas de Gestión, temporizador, cola persistente, `/vision/ingest` y
`/vision/tables-state`.
"""

import socket
import sys
import threading
import time
from pathlib import Path

import httpx
import pytest
import uvicorn

from restaurant_backend.api.main import create_app
from restaurant_backend.core.config import Settings

VISION = Path(__file__).resolve().parents[1] / "vision"
BASE = "/api/restaurants/demo"


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@pytest.fixture
def live_api(tmp_path):
    settings = Settings(
        _env_file=None,
        database_url="sqlite:///" + (tmp_path / "e2e.sqlite").as_posix(),
        environment="test",
        initialize_test_database=True,
        gemini_api_key=None,
        recordings_directory=str(tmp_path / "grabaciones"),
    )
    port = _free_port()
    server = uvicorn.Server(
        uvicorn.Config(create_app(settings), host="127.0.0.1", port=port, log_level="warning", lifespan="on")
    )
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.time() + 20
    while not server.started:
        assert thread.is_alive() and time.time() < deadline, "La API de prueba no arrancó"
        time.sleep(0.05)
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        server.should_exit = True
        thread.join(timeout=10)


@pytest.fixture
def vision_modules():
    sys.path.insert(0, str(VISION))
    try:
        import bridge
        import simular_alerta

        yield bridge, simular_alerta
    finally:
        sys.path.remove(str(VISION))


def test_unattended_alert_end_to_end_without_camera(live_api, vision_modules, tmp_path):
    bridge, simular_alerta = vision_modules

    with httpx.Client(base_url=live_api, timeout=10) as http:
        token = http.post(
            "/api/auth/login", json={"email": "admin@demo.local", "password": "demo1234"}
        ).json()["accessToken"]
        manager = {"Authorization": "Bearer " + token}
        assert http.patch(BASE, headers=manager, json={"thresholdSeconds": 15}).status_code == 200
        zone = http.post(
            BASE + "/zones",
            headers=manager,
            json={"tableId": "t1", "points": [[0.1, 0.1], [0.5, 0.1], [0.5, 0.6], [0.1, 0.6]]},
        )
        assert zone.status_code == 200, zone.text
        device = http.post(BASE + "/vision/devices", headers=manager, json={"name": "Simulación"})
        assert device.status_code == 201, device.text

        client = bridge.BetaClient(live_api, device.json()["token"], "demo")
        outbox = bridge.Outbox(tmp_path / "cola.sqlite")
        try:
            result = simular_alerta.run(client, outbox, step=5.0, log=lambda *_: None)
            assert outbox.pending(client) == []
        finally:
            outbox.close()

        assert result["table"] == "t1"
        assert result["stats"]["errors"] == 0
        events = http.get(BASE + "/vision-events", headers=manager).json()
        camera = [e for e in events if e["tableId"] == "t1" and e["source"] == "sam2-live"]
        kinds = [e["eventType"] for e in camera]
        # La ocupación abre la visita de la mesa (no es una alerta); luego una sola
        # alerta de desatención y su cierre cuando llega el mesero.
        assert sorted(kinds) == ["table_attended", "table_unattended"], camera
        alert = next(e for e in camera if e["eventType"] == "table_unattended")
        assert alert["acknowledgedAt"] is not None

        tables = http.get(BASE + "/tables", headers=manager).json()
        t1 = next(t for t in tables if t["id"] == "t1")
        assert t1["status"] == "occupied", t1

        state = http.get(BASE + "/vision/tables-state", headers=manager)
        assert state.status_code == 200, state.text
        body = state.json()
        assert body["status"] == "ready", body
        counts = body["state"]["counts"]
        assert counts["tables"] == 1 and counts["occupied"] == 1 and counts["unattended"] == 0, counts
