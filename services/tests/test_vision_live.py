import base64
from datetime import timedelta

from sqlalchemy import select

from restaurant_backend.core.security import timestamp, utcnow
from restaurant_backend.database.models import User
from restaurant_backend.services import vision_live

LIVE = "/api/restaurants/demo/vision/live"


def device(client, headers, rid="demo"):
    response = client.post(
        f"/api/restaurants/{rid}/vision/devices", headers=headers, json={"name": "Cámara de prueba"}
    )
    assert response.status_code == 201
    return response.json(), {"Authorization": "Bearer " + response.json()["token"]}


def sample(client, index=0):
    frames = client.app.state.settings.frames_directory
    return base64.b64encode((frames / f"{index:05d}.jpg").read_bytes()).decode()


def payload(client, captured_at=None, **overrides):
    return {
        "source": "sample",
        "capturedAt": timestamp(captured_at or utcnow()),
        "jpeg": sample(client),
        "frameSeq": 1,
        **overrides,
    }


def test_session_device_and_restaurant_are_checked_on_every_operation(client, headers):
    manager = headers()
    platform = headers("plataforma@demo.local")
    waiter = headers("mesero@demo.local")
    other = client.post(
        "/api/restaurants",
        headers=platform,
        json={"slug": "prueba-live", "name": "Otro local", "city": "Monterrey"},
    ).json()["id"]
    other_live = f"/api/restaurants/{other}/vision/live"
    camera, token = device(client, manager)
    _, other_token = device(client, platform, other)
    assert client.get(LIVE).status_code == 401
    assert client.get(LIVE, headers=token).status_code == 401
    assert client.get(LIVE, headers=waiter).status_code == 403
    assert client.get(other_live, headers=manager).status_code == 403
    assert client.post(LIVE, headers=manager, json=payload(client)).status_code == 401
    assert client.post(other_live, headers=token, json=payload(client)).status_code == 403
    assert client.post(LIVE, headers=token, json=payload(client)).status_code == 200
    assert (
        client.post(other_live, headers=other_token, json=payload(client, jpeg=sample(client, 1))).status_code
        == 200
    )
    response = client.get(LIVE, headers=manager)
    assert response.headers["Cache-Control"] == "no-store"
    assert response.json()["frame"]["cameraId"] == camera["id"]
    assert response.json()["frame"]["restaurantId"] == "demo"
    assert client.get(other_live, headers=platform).json()["frame"]["jpeg"] == sample(client, 1)

    with client.app.state.database.sessions.begin() as db:
        db.scalar(select(User).where(User.email == "admin@demo.local")).role = "mesero"
    assert client.get(LIVE, headers=manager).status_code == 403
    assert (
        client.delete(f"/api/restaurants/demo/vision/devices/{camera['id']}", headers=platform).status_code
        == 200
    )
    assert client.get(LIVE, headers=platform).json() == {"status": "offline"}
    assert client.post(LIVE, headers=token, json=payload(client)).status_code == 401


def test_expiration_order_limit_and_reconnection(client, headers, monkeypatch):
    manager = headers()
    now = utcnow()
    elapsed = 100.0
    monkeypatch.setattr(vision_live, "utcnow", lambda: now)
    monkeypatch.setattr(vision_live, "monotonic", lambda: elapsed)
    _, token = device(client, manager)
    replacement, rival = device(client, manager)
    assert client.post(LIVE, headers=token, json=payload(client, now)).status_code == 200
    assert client.post(LIVE, headers=rival, json=payload(client, now)).status_code == 409
    assert client.post(LIVE, headers=token, json=payload(client, now)).status_code == 409
    now += timedelta(milliseconds=100)
    response = client.post(LIVE, headers=token, json=payload(client, now, frameSeq=2))
    assert response.status_code == 429 and response.headers["Retry-After"] == "1"
    now += timedelta(seconds=5)
    elapsed += 5.1
    assert client.get(LIVE, headers=manager).json() == {"status": "offline"}
    assert (
        client.post(LIVE, headers=token, json=payload(client, now - timedelta(seconds=6))).status_code == 409
    )
    assert client.post(LIVE, headers=rival, json=payload(client, now)).status_code == 200
    assert client.get(LIVE, headers=manager).json()["frame"]["cameraId"] == replacement["id"]


def test_masks_belong_to_the_current_upload_and_limits_hold(client, headers, monkeypatch):
    manager = headers()
    now = utcnow()
    elapsed = 200.0
    monkeypatch.setattr(vision_live, "utcnow", lambda: now)
    monkeypatch.setattr(vision_live, "monotonic", lambda: elapsed)
    _, token = device(client, manager)
    assert (
        client.post(LIVE, headers=token, json=payload(client, now, analysisStatus="ready")).status_code == 400
    )
    assert client.post(LIVE, headers=token, json=payload(client, now, jpeg="aW52YWxpZA==")).status_code == 400
    oversized = "A" * (4 * ((vision_live.MAX_JPEG_BYTES + 2) // 3) + 4)
    assert client.post(LIVE, headers=token, json=payload(client, now, jpeg=oversized)).status_code == 413
    chunks = (b"x" * 100_000 for _ in range(19))
    assert client.post(LIVE, headers=token, content=chunks).status_code == 413
    annotated = sample(client, 1)
    assert (
        client.post(LIVE, headers=token, json=payload(client, now, annotatedJpeg=annotated)).status_code
        == 200
    )
    frame = client.get(LIVE, headers=manager).json()["frame"]
    assert (frame["analysisStatus"], frame["annotatedJpeg"]) == ("ready", annotated)
    now += timedelta(milliseconds=250)
    elapsed += 0.25
    assert (
        client.post(
            LIVE, headers=token, json=payload(client, now, frameSeq=2, analysisStatus="degraded")
        ).status_code
        == 200
    )
    frame = client.get(LIVE, headers=manager).json()["frame"]
    assert frame["analysisStatus"] == "degraded"
    assert "annotatedJpeg" not in frame
