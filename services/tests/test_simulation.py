import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from restaurant_backend.api.main import create_app
from restaurant_backend.core.config import SERVICES_ROOT, Settings
from restaurant_backend.database.models import Base, Order, Product, Restaurant, TableVisit
from restaurant_backend.modules.simulation.seed import seed_simulation, validate_target


@pytest.fixture
def simulation(tmp_path):
    settings = Settings(
        database_url="sqlite:///" + (tmp_path / "isolated.sqlite").as_posix(),
        environment="test",
        initialize_test_database=False,
        public_origin="http://127.0.0.1:5185",
    )
    app = create_app(settings)
    database = app.state.database
    Base.metadata.create_all(database.engine)
    with database.sessions.begin() as db:
        assert seed_simulation(db, settings)["created"] is True
    with TestClient(app) as client:
        yield client, database, settings


def test_simulation_is_coherent_and_uses_real_routes(simulation):
    client, _, _ = simulation
    login = client.post("/api/auth/login", json={"email": "admin@simulation.test", "password": "simula1234"})
    assert login.status_code == 200
    auth = {"Authorization": "Bearer " + login.json()["accessToken"]}
    base = "/api/restaurants/sim-brandon"
    menu = client.get(base + "/ordering-menu", headers=auth).json()
    dish = next(row for row in menu if row["id"] == "sim-p1")
    assert len(dish["options"]["groups"]) == 2
    assert dish["options"]["revision"] == 1
    report = client.get(base + "/reports", headers=auth).json()
    assert report == {
        "tables": 10,
        "occupied": 5,
        "activeOrders": 4,
        "paidOrders": 2,
        "revenueCents": 86500,
        "averageFirstServiceSeconds": 120,
        "reservations": 3,
        "alerts": 1,
    }
    state = client.get(base + "/floor-state", headers=auth).json()
    tables = {row["id"]: row for row in state["tables"]}
    assert tables["sim-t1"]["activeVisit"] is None
    assert tables["sim-t2"]["activeVisit"]["guestCount"] is None
    assert tables["sim-t7"]["availability"] == "cleaning"
    assert tables["sim-t8"]["availability"] == "blocked"
    layout = client.get(base + "/floor-layout", headers=auth).json()
    assert len(layout["areas"]) == 2 and sum(len(a["tables"]) for a in layout["areas"]) == 10
    public = client.get("/public/restaurants/la-terraza-simulacion").json()
    assert len(public["menu"]) == 6
    assert all("inactivo" not in p["name"] for p in public["menu"])
    assert len(client.get(base + "/page/history", headers=auth).json()) == 1
    assert len(client.get(base + "/mail", headers=auth).json()) == 4
    assert len(client.get(base + "/zones", headers=auth).json()) == 1
    events = client.get(base + "/vision-events", headers=auth).json()
    assert all(row["payload"]["inference"] is False for row in events)
    # No puede cobrar el pedido listo hasta entregarlo; después sí usa el flujo real.
    assert client.post(base + "/tables/sim-t5/checkout", headers=auth).status_code == 409
    ready = next(row for row in client.get(base + "/orders", headers=auth).json() if row["status"] == "ready")
    assert (
        client.patch(base + "/orders/" + ready["id"], headers=auth, json={"status": "served"}).status_code
        == 200
    )
    assert client.post(base + "/tables/sim-t5/checkout", headers=auth).status_code == 200


def test_simulation_does_not_reset_changes_or_duplicate_records(simulation):
    _, database, settings = simulation
    with database.sessions.begin() as db:
        opened = list(db.scalars(select(TableVisit.opened_at).order_by(TableVisit.id)))
        db.get(Product, "sim-p1").price_cents = 13000
    with database.sessions.begin() as db:
        assert seed_simulation(db, settings)["created"] is False
        assert db.get(Product, "sim-p1").price_cents == 13000
        assert list(db.scalars(select(TableVisit.opened_at).order_by(TableVisit.id))) == opened
        assert db.scalar(select(func.count(Order.id))) == 7
        assert db.scalar(select(func.count(Restaurant.id))) == 1


def test_visual_scene_is_opt_in_and_does_not_reapply_on_existing_data(tmp_path):
    settings = Settings(
        database_url="sqlite:///" + (tmp_path / "visual.sqlite").as_posix(),
        environment="test",
        initialize_test_database=False,
    )
    app = create_app(settings)
    database = app.state.database
    Base.metadata.create_all(database.engine)
    with database.sessions.begin() as db:
        assert seed_simulation(db, settings, visual=True)["visualScene"] is True
        count = db.scalar(select(func.count(Order.id)))
        assert count == 9
    with TestClient(app) as client:
        token = client.post(
            "/api/auth/login", json={"email": "admin@simulation.test", "password": "simula1234"}
        ).json()["accessToken"]
        tables = client.get(
            "/api/restaurants/sim-brandon/floor-state", headers={"Authorization": "Bearer " + token}
        ).json()["tables"]
        mixed = next(row for row in tables if row["id"] == "sim-t3")
        assert [row["state"] for row in mixed["activeVisit"]["visual"]["places"]] == [
            "eating",
            "dirty",
            "waiting",
        ]
    with database.sessions.begin() as db:
        assert seed_simulation(db, settings, visual=True)["created"] is False
        assert db.scalar(select(func.count(Order.id))) == count
    database.engine.dispose()


def test_simulation_refuses_nonempty_normal_database(client):
    database = client.app.state.database
    with database.sessions.begin() as db:
        with pytest.raises(ValueError, match="vacía"):
            seed_simulation(db, client.app.state.settings)
        assert db.get(Restaurant, "demo") is not None
        assert db.get(Restaurant, "sim-brandon") is None


@pytest.mark.parametrize(
    "url",
    [
        "postgresql://invalid.example/db",
        "sqlite:///:memory:",
        "sqlite:///" + (SERVICES_ROOT / "data/beta.sqlite").as_posix(),
        "sqlite:///" + (SERVICES_ROOT / "other/gestion-simulation.sqlite").as_posix(),
    ],
)
def test_simulation_cli_rejects_other_targets(url):
    with pytest.raises(ValueError):
        validate_target(Settings(database_url=url, environment="test"))


def test_simulation_cli_only_allows_its_local_database():
    settings = Settings(
        database_url="sqlite:///" + (SERVICES_ROOT / "data/gestion-simulation.sqlite").as_posix()
    )
    assert validate_target(settings).name == "gestion-simulation.sqlite"
    with pytest.raises(ValueError, match="deshabilitada"):
        validate_target(settings.model_copy(update={"environment": "production"}))
