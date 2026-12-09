import base64

from restaurant_backend.core.security import timestamp, utcnow

BASE = "/api/restaurants/demo/vision"


def camera(client, manager):
    response = client.post(BASE + "/devices", headers=manager, json={"name": "Cámara de calibración"})
    assert response.status_code == 201
    return {"Authorization": "Bearer " + response.json()["token"]}


def sample(client):
    return (client.app.state.settings.frames_directory / "00000.jpg").read_bytes()


def test_reference_photo_comes_from_the_live_camera(client, headers):
    manager = headers()
    waiter = headers("mesero@demo.local")
    assert client.get(BASE + "/calibration", headers=waiter).status_code == 403
    assert client.get(BASE + "/calibration/reference", headers=manager).status_code == 404
    # Sin señal no hay foto que tomar.
    assert client.post(BASE + "/calibration/reference", headers=manager).status_code == 409

    token = camera(client, manager)
    frame = {
        "source": "webcam",
        "capturedAt": timestamp(utcnow()),
        "jpeg": base64.b64encode(sample(client)).decode(),
        "frameSeq": 1,
    }
    assert client.post(BASE + "/live", headers=token, json=frame).status_code == 200
    taken = client.post(BASE + "/calibration/reference", headers=manager)
    assert taken.status_code == 200
    assert taken.json()["reference"]["capturedAt"]
    image = client.get(BASE + "/calibration/reference", headers=manager)
    assert image.headers["content-type"] == "image/jpeg"
    assert image.content == sample(client)
    # La fuente de video no expone la foto.
    assert set(client.get(BASE + "/source", headers=manager).json()) == {"kind", "label", "url"}


def test_analysis_waits_for_zones_and_reaches_the_camera(client, headers):
    manager = headers()
    token = camera(client, manager)
    for zone in client.get("/api/restaurants/demo/zones", headers=manager).json():
        client.delete(f"/api/restaurants/demo/zones/{zone['id']}", headers=manager)
    assert client.get(BASE + "/config", headers=token).json()["analysisActive"] is False
    refused = client.put(BASE + "/calibration/analysis", headers=manager, json={"active": True})
    assert refused.status_code == 400

    table = client.get("/api/restaurants/demo/tables", headers=manager).json()[0]["id"]
    zone = {"tableId": table, "points": [[0.1, 0.1], [0.4, 0.1], [0.4, 0.4]]}
    assert client.post("/api/restaurants/demo/zones", headers=manager, json=zone).status_code == 200
    started = client.put(BASE + "/calibration/analysis", headers=manager, json={"active": True})
    assert started.json() == {"reference": None, "analysisActive": True, "zones": 1}
    assert client.get(BASE + "/config", headers=token).json()["analysisActive"] is True
    client.put(BASE + "/calibration/analysis", headers=manager, json={"active": False})
    assert client.get(BASE + "/config", headers=token).json()["analysisActive"] is False
