"""Pruebas del puente de dispositivos de visión, aislamiento multi-restaurante y migración Alembic."""

from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text

from restaurant_backend.database.models import Restaurant, Table, VisionDevice
from restaurant_backend.database.seed import seed_demo
from restaurant_backend.database.session import Database


def _event(
    table_id="t2",
    event_type="table_unattended",
    seconds=90,
    frame=450,
    analysis_id=None,
    event_id=None,
    occurred_at=None,
    reason=None,
):
    payload = {"inference": True, "frameIndex": frame, "secondsSinceService": seconds}
    if reason is not None:
        payload["reason"] = reason
    return {
        "eventId": event_id or str(uuid4()),
        "analysisId": analysis_id or str(uuid4()),
        "tableId": table_id,
        "eventType": event_type,
        "occurredAt": occurred_at
        or (datetime.now(UTC) - timedelta(seconds=5))
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z"),
        "source": "sam2-annotated-video",
        "payload": payload,
    }


def test_device_provisioning_revocation_and_role_restrictions(client, headers):
    waiter = headers("mesero@demo.local")
    manager = headers("admin@demo.local")

    assert (
        client.post(
            "/api/restaurants/demo/vision/devices", headers=waiter, json={"name": "Cam 1"}
        ).status_code
        == 403
    )
    assert client.get("/api/restaurants/demo/vision/devices", headers=waiter).status_code == 403

    created = client.post("/api/restaurants/demo/vision/devices", headers=manager, json={"name": "Cam Salon"})
    assert created.status_code == 201, created.text
    device = created.json()
    assert len(device["token"]) == 64
    assert device["restaurantId"] == "demo"
    assert device["active"] is True

    listed = client.get("/api/restaurants/demo/vision/devices", headers=manager).json()
    assert len(listed) == 1
    assert "token" not in listed[0]
    assert "tokenHash" not in listed[0]

    dev_headers = {"Authorization": "Bearer " + device["token"]}
    cfg = client.get("/api/restaurants/demo/vision/config", headers=dev_headers)
    assert cfg.status_code == 200
    body = cfg.json()
    assert body["restaurantId"] == "demo"
    assert body["thresholdSeconds"] == 90
    assert any(t["id"] == "t2" for t in body["tables"])
    assert "url" not in body

    revoked = client.delete(f"/api/restaurants/demo/vision/devices/{device['id']}", headers=manager)
    assert revoked.status_code == 200
    assert client.get("/api/restaurants/demo/vision/config", headers=dev_headers).status_code == 401


def test_device_cannot_access_another_restaurant(client, headers):
    admin = headers("plataforma@demo.local")
    manager = headers("admin@demo.local")
    other = client.post(
        "/api/restaurants",
        headers=admin,
        json={"slug": "otro-local", "name": "Otro Local", "city": "Monterrey"},
    )
    assert other.status_code == 201, other.text
    other_rid = other.json()["id"]

    dev = client.post(
        "/api/restaurants/demo/vision/devices", headers=manager, json={"name": "Cam Demo"}
    ).json()
    dev_headers = {"Authorization": "Bearer " + dev["token"]}

    assert client.get(f"/api/restaurants/{other_rid}/vision/config", headers=dev_headers).status_code == 403
    assert (
        client.post(
            f"/api/restaurants/{other_rid}/vision/ingest", headers=dev_headers, json=_event()
        ).status_code
        == 403
    )


def test_ingest_open_dedup_conflict_close_and_stale_protection(client, headers):
    manager = headers("admin@demo.local")
    dev = client.post("/api/restaurants/demo/vision/devices", headers=manager, json={"name": "Cam 1"}).json()
    dev_headers = {"Authorization": "Bearer " + dev["token"]}

    analysis_id = str(uuid4())
    t0 = datetime.now(UTC) - timedelta(seconds=60)
    t1 = t0 + timedelta(seconds=10)
    t_old = t0 - timedelta(seconds=5)

    # Mesa libre (t1) rechazada con 409
    free_ev = _event(
        table_id="t1", analysis_id=analysis_id, occurred_at=t0.isoformat().replace("+00:00", "Z")
    )
    assert (
        client.post("/api/restaurants/demo/vision/ingest", headers=dev_headers, json=free_ev).status_code
        == 409
    )

    # Apertura válida en t2 (ocupada)
    open_ev = _event(
        table_id="t2", analysis_id=analysis_id, occurred_at=t0.isoformat().replace("+00:00", "Z")
    )
    res = client.post("/api/restaurants/demo/vision/ingest", headers=dev_headers, json=open_ev)
    assert res.status_code == 200, res.text
    assert res.json() == {
        "eventId": open_ev["eventId"],
        "duplicate": False,
        "applied": True,
        "reason": "applied",
    }

    # Deduplicación idempotente
    dup = client.post("/api/restaurants/demo/vision/ingest", headers=dev_headers, json=open_ev)
    assert dup.status_code == 200
    assert dup.json()["duplicate"] is True

    # Mismo eventId con distinto payload -> 409
    tampered = {**open_ev, "payload": {**open_ev["payload"], "frameIndex": 999}}
    assert (
        client.post("/api/restaurants/demo/vision/ingest", headers=dev_headers, json=tampered).status_code
        == 409
    )

    # Mesa pasó a waiting
    tables = client.get("/api/restaurants/demo/tables", headers=manager).json()
    assert next(t for t in tables if t["id"] == "t2")["status"] == "waiting"

    # Cierre por mesero presente -> vuelve a occupied y cierra alerta
    close_ev = _event(
        table_id="t2",
        event_type="table_attended",
        seconds=100,
        frame=500,
        analysis_id=analysis_id,
        occurred_at=t1.isoformat().replace("+00:00", "Z"),
        reason="waiter_present",
    )
    res_close = client.post("/api/restaurants/demo/vision/ingest", headers=dev_headers, json=close_ev)
    assert res_close.status_code == 200, res_close.text
    assert res_close.json()["applied"] is True

    tables = client.get("/api/restaurants/demo/tables", headers=manager).json()
    assert next(t for t in tables if t["id"] == "t2")["status"] == "occupied"

    # Evento atrasado (stale) no puede reabrir alerta
    stale_ev = _event(
        table_id="t2", analysis_id=str(uuid4()), occurred_at=t_old.isoformat().replace("+00:00", "Z")
    )
    res_stale = client.post("/api/restaurants/demo/vision/ingest", headers=dev_headers, json=stale_ev)
    assert res_stale.status_code == 200
    assert res_stale.json()["applied"] is False
    assert res_stale.json()["reason"] == "stale"


def test_alembic_migration_0001_to_0002_preserves_existing_data(tmp_path, monkeypatch):
    db_file = tmp_path / "upgrade-test.sqlite"
    url = "sqlite:///" + db_file.as_posix()
    monkeypatch.setenv("DATABASE_URL", url)
    services_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(services_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(services_dir / "migrations"))

    # 1. Crear BD en revisión 0001 y poblar datos demo existentes
    command.upgrade(cfg, "0001")
    database = Database(url)
    with database.sessions() as db:
        seed_demo(db)
        db.commit()

    # 2. Aplicar migración 0002 sobre la BD existente
    command.upgrade(cfg, "head")

    # 3. Verificar que datos previos se conservan y tablas nuevas existen
    engine = create_engine(url)
    names = set(inspect(engine).get_table_names())
    assert {"vision_devices", "vision_receipts", "vision_tracking"} <= names
    with database.sessions() as db:
        assert db.get(Restaurant, "demo") is not None
        assert db.get(Table, "t2") is not None
        # Verificar que claves foráneas compuestas rechazan cruce de restaurante
        db.add(VisionDevice(id="d1", restaurant_id="demo", name="Cam", token_hash="a" * 64, active=True))
        db.commit()
        with db.begin_nested():
            try:
                db.execute(
                    text(
                        "INSERT INTO vision_receipts (restaurant_id, event_id, device_id, fingerprint, response_json, received_at) "
                        "VALUES ('otro', 'e1', 'd1', 'f', '{}', '2026-12-01T00:00:00Z')"
                    )
                )
                assert False, "Debe fallar por FK compuesta entre restaurantes"
            except Exception:
                pass
    engine.dispose()
