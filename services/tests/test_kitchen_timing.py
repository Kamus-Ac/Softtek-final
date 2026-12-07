import json
from datetime import UTC, datetime

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import inspect, select, text
from test_kitchen_production import BASE, act, create

from restaurant_backend.api.main import create_app
from restaurant_backend.core.config import SERVICES_ROOT, Settings
from restaurant_backend.database.models import Order, OrderItem, User
from restaurant_backend.database.seed import seed_demo
from restaurant_backend.database.session import Database
from restaurant_backend.modules.kitchen.production_models import KitchenActionEvent, KitchenLineState
from restaurant_backend.modules.ordering import history


def stamp(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def base(order):
    return next(line for line in order["production"]["lines"] if line["componentId"] == "base")


def test_recorded_completion_times_recovery_permissions_and_paid_guard(client, headers):
    admin, chef, waiter = headers(), headers("cocina@demo.local"), headers("mesero@demo.local")
    order = create(client, admin)
    sold = order["items"]
    for action in ("prepare", "ready"):
        order = act(client, chef, order, action).json()
    assert base(order)["startedAt"] is not None and base(order)["readyAt"] is None
    for action in ("prepare", "ready"):
        response = act(client, chef, order, action)
        assert response.status_code == 200, response.text
        order = response.json()
    finished = base(order)["readyAt"]
    assert stamp(finished) >= stamp(base(order)["startedAt"])
    order = act(client, waiter, order, "serve").json()
    assert base(order)["servedAt"] is None
    order = act(client, waiter, order, "serve").json()
    delivered = base(order)["servedAt"]
    assert stamp(delivered) >= stamp(finished)
    for actor in (chef, waiter):
        assert (
            act(
                client, actor, order, "recover", fromStatus="served", reason="Registro equivocado"
            ).status_code
            == 403
        )
    assert act(client, admin, order, "recover", fromStatus="served").status_code == 422
    before = order
    corrected = act(client, admin, order, "recover", fromStatus="served", reason="Registro equivocado")
    assert corrected.status_code == 200, corrected.text
    order = corrected.json()
    assert base(order)["served"] == 1 and base(order)["ready"] == 1
    assert base(order)["servedAt"] is None and stamp(base(order)["readyAt"]) == stamp(finished)
    assert order["items"] == sold and order["totalCents"] == 31000
    assert (
        act(client, admin, before, "recover", fromStatus="served", reason="Registro equivocado").status_code
        == 409
    )
    events = client.get(BASE + "/orders/" + order["id"] + "/production-history", headers=admin).json()
    changes = [entry for entry in events if entry["action"] == "recover"]
    assert len(changes) == 1
    assert stamp(changes[0]["before"]["servedAt"]) == stamp(delivered)
    assert changes[0]["after"]["servedAt"] is None
    for status in ("ready", "served"):
        response = client.patch(
            BASE + "/orders/" + order["id"],
            headers=admin,
            json={"status": status, "expectedRevision": order["revision"]},
        )
        assert response.status_code == 200, response.text
        order = response.json()
    assert client.post(BASE + "/tables/t1/checkout", headers=admin).status_code == 200
    paid = next(row for row in client.get(BASE + "/orders", headers=admin).json() if row["id"] == order["id"])
    assert (
        act(client, admin, paid, "recover", fromStatus="served", reason="No reabrir cobro").status_code == 409
    )
    assert paid["items"] == sold and paid["totalCents"] == 31000


def test_correction_to_pending_preserves_audit_and_clock_is_scoped_utc(client, headers):
    admin, chef = headers(), headers("cocina@demo.local")
    order = create(client, admin)
    order = act(client, chef, order, "prepare", 2).json()
    original = base(order)["startedAt"]
    response = act(
        client, admin, order, "recover", 2, fromStatus="preparing", reason="Inicio marcado por error"
    )
    assert response.status_code == 200, response.text
    order = response.json()
    assert order["status"] == "new" and base(order)["pending"] == 2
    assert base(order)["startedAt"] is None
    events = client.get(BASE + "/orders/" + order["id"] + "/production-history", headers=admin).json()
    assert stamp(events[-1]["before"]["startedAt"]) == stamp(original)
    assert events[-1]["after"]["startedAt"] is None
    restarted = act(client, chef, order, "prepare").json()
    assert stamp(base(restarted)["startedAt"]) >= stamp(original)
    clock = client.get(BASE + "/kitchen/clock", headers=chef)
    assert clock.status_code == 200
    current = stamp(clock.json()["serverNow"])
    assert current.utcoffset().total_seconds() == 0
    assert abs((datetime.now(UTC) - current).total_seconds()) < 30
    assert client.get(BASE + "/kitchen/clock").status_code == 401
    assert client.get("/api/restaurants/other/kitchen/clock", headers=chef).status_code == 403


def test_timing_migration_preserves_old_rows_and_does_not_invent_finish_dates(tmp_path, monkeypatch):
    url = "sqlite:///" + (tmp_path / "legacy-kitchen.sqlite").as_posix()
    monkeypatch.setenv("DATABASE_URL", url)
    if Settings().database_url != url:
        raise AssertionError("La migración de prueba no seleccionó su base aislada")
    cfg = Config(str(SERVICES_ROOT / "alembic.ini"))
    cfg.set_main_option("script_location", str(SERVICES_ROOT / "migrations"))
    command.upgrade(cfg, "kitchen_0013")
    database = Database(url)
    began = datetime(2026, 12, 1, 12, tzinfo=UTC)
    with database.sessions.begin() as db:
        seed_demo(db)
        actor = db.scalar(select(User).where(User.restaurant_id == "demo", User.role == "gerente"))
        order = Order(
            restaurant_id="demo",
            table_id="t1",
            item="Legacy",
            quantity=2,
            total_cents=24000,
            notes="",
            status="preparing",
            created_at=began,
            updated_at=began,
        )
        db.add(order)
        db.flush()
        item = OrderItem(
            restaurant_id="demo",
            order_id=order.id,
            product_id="p1",
            name="Legacy",
            quantity=2,
            price_cents=12000,
        )
        db.add(item)
        db.flush()
        history.record(db, order, None, actor, "Registro anterior sin fechas de fin")
        db.execute(
            KitchenLineState.__table__.insert().values(
                item_id=item.id,
                component_id="base",
                restaurant_id="demo",
                order_id=order.id,
                preparing=2,
                ready=0,
                served=0,
                station_label="Caliente",
                started_at=began,
            )
        )
        old = {
            "itemId": item.id,
            "componentId": "base",
            "componentName": "Legacy",
            "componentKind": "dish",
            "quantity": 2,
            "pending": 2,
            "preparing": 0,
            "ready": 0,
            "served": 0,
            "stationLabel": "Caliente",
            "startedAt": None,
        }
        after = old | {"pending": 0, "preparing": 2, "startedAt": began.isoformat()}
        db.add(
            KitchenActionEvent(
                restaurant_id="demo",
                order_id=order.id,
                item_id=item.id,
                component_id="base",
                order_revision=1,
                actor_id=actor.id,
                actor_name=actor.name,
                action="bulk-preparing",
                quantity=2,
                reason="Registro antiguo",
                before_json=json.dumps(old),
                after_json=json.dumps(after),
                occurred_at=began,
            )
        )
        oid, iid = order.id, item.id
    command.upgrade(cfg, "head")
    with database.sessions() as db:
        row = db.get(KitchenLineState, (iid, "base"))
        assert row.preparing == 2 and row.ready_at is None and row.served_at is None
    command.downgrade(cfg, "kitchen_0013")
    assert "ready_at" not in {
        column["name"] for column in inspect(database.engine).get_columns("kitchen_line_state")
    }
    with database.engine.connect() as connection:
        assert tuple(
            connection.execute(text("SELECT preparing, ready, served FROM kitchen_line_state")).one()
        ) == (2, 0, 0)
    command.upgrade(cfg, "head")
    database.engine.dispose()
    with TestClient(
        create_app(Settings(database_url=url, environment="test", initialize_test_database=False))
    ) as legacy:
        session = legacy.post(
            "/api/auth/login", json={"email": "admin@demo.local", "password": "demo1234"}
        ).json()
        response = legacy.get(
            BASE + "/orders/" + oid + "/production-history",
            headers={"Authorization": "Bearer " + session["accessToken"]},
        )
        assert response.status_code == 200, response.text
        assert response.json()[0]["before"]["readyAt"] is None
        assert response.json()[0]["after"]["servedAt"] is None
