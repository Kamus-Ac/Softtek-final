"""Grabaciones tipo videovigilancia: subida por dispositivo, lista y reproducción solo para gerencia."""

import json
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from restaurant_backend.api.main import create_app
from restaurant_backend.core.config import Settings
from restaurant_backend.services import vision_recordings

MP4 = b"\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2" + b"\x00" * 64


def _iso(moment):
    return moment.isoformat(timespec="milliseconds").replace("+00:00", "Z")


@pytest.fixture
def setup(tmp_path):
    settings = Settings(
        _env_file=None,
        database_url="sqlite:///" + (tmp_path / "test.sqlite").as_posix(),
        environment="test",
        initialize_test_database=True,
        gemini_api_key=None,
        recordings_directory=tmp_path / "recordings",
        recordings_retention_hours=2,
    )
    with TestClient(create_app(settings)) as client:

        def login(address):
            response = client.post("/api/auth/login", json={"email": address, "password": "demo1234"})
            return {"Authorization": "Bearer " + response.json()["accessToken"]}

        manager = login("admin@demo.local")
        device = client.post(
            "/api/restaurants/demo/vision/devices", headers=manager, json={"name": "Cam"}
        ).json()
        yield (
            client,
            manager,
            login("mesero@demo.local"),
            {"Authorization": "Bearer " + device["token"]},
            tmp_path,
        )


def _upload(client, headers, start, seconds=60, body=MP4):
    return client.post(
        "/api/restaurants/demo/vision/recordings",
        params={
            "startedAt": _iso(start),
            "endedAt": _iso(start + timedelta(seconds=seconds)),
            "frames": "240",
        },
        headers={**headers, "Content-Type": "video/mp4"},
        content=body,
    )


def test_upload_list_play_and_permissions(setup):
    client, manager, waiter, device, _ = setup
    start = datetime.now(UTC) - timedelta(minutes=10)
    assert _upload(client, {}, start).status_code == 401
    assert _upload(client, manager, start).status_code == 401  # la sesión de gerente no sube video
    assert _upload(client, device, start, body=b"no es video").status_code == 400
    assert _upload(client, device, start, seconds=900).status_code == 400
    assert _upload(client, device, datetime.now(UTC) + timedelta(minutes=5)).status_code == 400

    first = _upload(client, device, start)
    assert first.status_code == 201, first.text
    second = _upload(client, device, start + timedelta(seconds=60)).json()

    url = "/api/restaurants/demo/vision/recordings"
    assert client.get(url, headers=waiter).status_code == 403
    listed = client.get(url, headers=manager).json()
    assert [r["id"] for r in listed["recordings"]] == [second["id"], first.json()["id"]]
    assert listed["retentionHours"] == 2
    assert listed["recordings"][0]["frames"] == 240

    window = client.get(
        url,
        headers=manager,
        params={"since": _iso(start + timedelta(seconds=90)), "until": _iso(start + timedelta(seconds=100))},
    ).json()
    assert [r["id"] for r in window["recordings"]] == [second["id"]]

    video = client.get(f"{url}/{second['id']}", headers=manager)
    assert video.status_code == 200
    assert video.headers["content-type"] == "video/mp4"
    assert video.content == MP4
    assert client.get(f"{url}/{second['id']}", headers=waiter).status_code == 403
    assert client.get(f"{url}/..%2F..%2Fetc", headers=manager).status_code == 404
    assert client.get(f"{url}/20991231T000000Z-deadbeef", headers=manager).status_code == 404


def test_blocks_larger_than_the_general_body_limit_are_accepted(setup):
    client, manager, _, device, _ = setup
    big = MP4 + b"\x00" * (3 * 1024 * 1024)  # 3 MB: un bloque de 30 s a 640x480
    response = _upload(client, device, datetime.now(UTC) - timedelta(minutes=3), body=big)
    assert response.status_code == 201, response.text
    assert response.json()["sizeBytes"] == len(big)
    too_big = _upload(
        client, device, datetime.now(UTC) - timedelta(minutes=2), body=MP4 + b"\x00" * (51 * 1024 * 1024)
    )
    assert too_big.status_code == 413


def test_retention_and_space_limit_remove_oldest(setup):
    client, manager, _, device, tmp_path = setup
    root = tmp_path / "recordings"
    old = datetime.now(UTC) - timedelta(hours=3)
    fresh = datetime.now(UTC) - timedelta(minutes=5)
    for start in (old, fresh):
        meta = vision_recordings.save(
            root, "demo", "cam", MP4, _iso(start), _iso(start + timedelta(seconds=60)), "4"
        )
        assert meta["sizeBytes"] == len(MP4)
    assert vision_recordings.purge(root, "demo", retention_hours=2, max_bytes=10**9) == 1
    left = vision_recordings.listing(root, "demo", None, None)["recordings"]
    assert len(left) == 1

    # Exceder el espacio borra lo más antiguo aunque no haya vencido.
    vision_recordings.save(
        root, "demo", "cam", MP4, _iso(fresh + timedelta(minutes=1)), _iso(fresh + timedelta(minutes=2)), "4"
    )
    assert vision_recordings.purge(root, "demo", retention_hours=2, max_bytes=len(MP4)) == 1
    remaining = list((root / "demo").glob("*/*.json"))
    assert len(remaining) == 1
    assert json.loads(remaining[0].read_text())["startedAt"] == _iso(fresh + timedelta(minutes=1))


def test_live_frame_accepts_webcam_and_rtsp_sources():
    from restaurant_backend.services.vision_live import SOURCES

    assert {"webcam", "rtsp", "usb", "sample"} == set(SOURCES)
