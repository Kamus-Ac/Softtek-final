from concurrent.futures import ThreadPoolExecutor
from queue import Queue
from threading import Barrier

import pytest
from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from fastapi.testclient import TestClient
from sqlalchemy import event, inspect, select
from sqlalchemy.exc import IntegrityError
from starlette.websockets import WebSocketDisconnect
from test_floor_layout import payload as layout_payload
from test_workflows import booking
from test_zomak_ai import DEFAULT, PAGE, install

from restaurant_backend.core.config import SERVICES_ROOT
from restaurant_backend.database.models import ACTIVE_OWNER_INDEX, Product, RestaurantPage, Table, User
from restaurant_backend.database.seed import seed_demo
from restaurant_backend.database.session import Database

BASE = "/api/restaurants/demo"
PASSWORD = "fixture-staff-123"


def data(role, suffix):
    return {"role": role, "name": suffix, "email": f"{suffix}@example.test", "password": PASSWORD}


def create(client, auth, role, suffix, base=BASE):
    response = client.post(base + "/users", headers=auth, json=data(role, suffix))
    assert response.status_code == 201, response.text
    return response.json()


def login(client, user):
    response = client.post("/api/auth/login", json={"email": user["email"], "password": PASSWORD})
    assert response.status_code == 200, response.text
    return {"Authorization": "Bearer " + response.json()["accessToken"]}


def second_restaurant(client, platform):
    response = client.post(
        "/api/restaurants",
        headers=platform,
        json={"name": "Segundo restaurante", "slug": "segundo-equipo", "city": "Puebla"},
    )
    assert response.status_code == 201, response.text
    rid = response.json()["id"]
    return rid, f"/api/restaurants/{rid}"


def test_platform_owner_provisioning(client, headers):
    platform = headers("plataforma@demo.local")
    rid, other = second_restaurant(client, platform)
    owner = create(client, platform, "owner", "propietario-uno")
    other_owner = create(client, platform, "owner", "propietario-dos", other)
    for role in ("gerente", "mesero", "cocina"):
        assert create(client, platform, role, f"plataforma-{role}")["role"] == role

    for role, status in (("platform_admin", 403), ("customer", 403), ("invalid", 422)):
        assert (
            client.post(BASE + "/users", headers=platform, json=data(role, "denegado")).status_code == status
        )
    conflict = client.post(BASE + "/users", headers=platform, json=data("owner", "segundo-owner"))
    assert conflict.status_code == 409
    assert conflict.json()["code"] == "conflict"
    assert "ya tiene un propietario activo" in conflict.json()["error"]
    assert client.delete(BASE + "/users/" + owner["id"], headers=platform).status_code == 403
    assert client.delete(other + "/users/" + other_owner["id"], headers=platform).status_code == 403
    assert (
        client.post(
            "/api/restaurants/inexistente/users", headers=platform, json=data("owner", "sin-restaurante")
        ).status_code
        == 404
    )
    with client.app.state.database.sessions() as db:
        owners = db.scalars(select(User).where(User.role == "owner")).all()
        assert {(user.restaurant_id, user.active) for user in owners} == {("demo", True), (rid, True)}


def test_local_team_hierarchy(client, headers):
    platform = headers("plataforma@demo.local")
    manager = headers()
    other_id, other = second_restaurant(client, platform)
    owner = create(client, platform, "owner", "propietario-local")
    owner_headers = login(client, owner)
    other_owner = create(client, platform, "owner", "owner-externo", other)
    other_staff = create(client, platform, "mesero", "personal-externo", other)
    team = BASE + "/users"
    me = client.get("/api/auth/me", headers=owner_headers).json()
    assert me["restaurantId"] == "demo" and me["role"] == "owner"
    assert [row["id"] for row in client.get("/api/restaurants", headers=owner_headers).json()] == ["demo"]
    assert (
        client.post(
            "/api/restaurants",
            headers=owner_headers,
            json={"name": "Sin acceso", "slug": "sin-acceso", "city": "Puebla"},
        ).status_code
        == 403
    )
    assert client.get(other + "/tables", headers=owner_headers).status_code == 403
    assert (
        client.post(other + "/users", headers=owner_headers, json=data("gerente", "cruzado")).status_code
        == 403
    )
    assert client.delete(team + "/" + other_staff["id"], headers=owner_headers).status_code == 404
    assert client.delete(other + "/users/" + other_owner["id"], headers=owner_headers).status_code == 403
    assert client.delete(team + "/" + owner["id"], headers=owner_headers).status_code == 403

    attempted_reassignment = client.post(
        team,
        headers=owner_headers,
        json={**data("mesero", "asignacion-local"), "restaurantId": other_id},
    )
    assert attempted_reassignment.status_code == 201
    assert (
        client.get("/api/auth/me", headers=login(client, attempted_reassignment.json())).json()[
            "restaurantId"
        ]
        == "demo"
    )

    local_manager = create(client, owner_headers, "gerente", "gerente-local")
    for role in ("mesero", "cocina"):
        worker = create(client, owner_headers, role, f"owner-{role}")
        assert client.delete(team + "/" + worker["id"], headers=owner_headers).status_code == 200
        worker = create(client, manager, role, f"gerente-{role}")
        assert client.delete(team + "/" + worker["id"], headers=manager).status_code == 200

    for role in ("owner", "platform_admin", "customer"):
        assert client.post(team, headers=owner_headers, json=data(role, "bloqueado")).status_code == 403
    for role in ("gerente", "owner", "platform_admin", "customer"):
        assert client.post(team, headers=manager, json=data(role, "bloqueado")).status_code == 403
    for target in (local_manager["id"], owner["id"], "u-manager"):
        assert client.delete(team + "/" + target, headers=manager).status_code == 403
    assert client.patch(team + "/u-manager", headers=manager, json={"role": "owner"}).status_code == 405
    assert (
        client.patch(
            team + "/" + owner["id"], headers=owner_headers, json={"role": "platform_admin"}
        ).status_code
        == 405
    )
    assert client.delete(team + "/" + local_manager["id"], headers=owner_headers).status_code == 200

    for role, email in (("mesero", "mesero"), ("cocina", "cocina"), ("customer", "cliente")):
        low = headers(f"{email}@demo.local")
        assert client.get(team, headers=low).status_code == 403
        assert client.post(team, headers=low, json=data("mesero", f"denegado-{role}")).status_code == 403
        assert client.delete(team + "/u-waiter", headers=low).status_code == 403
        expected = 200 if role == "customer" else 403
        assert client.get("/api/customer/reservations", headers=low).status_code == expected


def test_last_manager_requires_an_active_administrator(client, headers):
    platform = headers("plataforma@demo.local")
    path = BASE + "/users/u-manager"
    assert client.delete(path, headers=platform).status_code == 409
    # A historical inactive owner does not replace the last active manager.
    with client.app.state.database.sessions.begin() as db:
        db.add(
            User(
                restaurant_id="demo",
                name="Histórico",
                email="historico@example.test",
                role="owner",
                password_hash="unused-test-hash",
                active=False,
            )
        )
    assert client.delete(path, headers=platform).status_code == 409
    owner_headers = login(client, create(client, platform, "owner", "responsable"))
    manager = headers()
    assert client.delete(path, headers=owner_headers).status_code == 200
    assert client.get(BASE, headers=manager).status_code == 401
    assert client.get(BASE + "/users", headers=owner_headers).status_code == 200


def test_owner_inherits_restaurant_operations(client, headers):
    platform = headers("plataforma@demo.local")
    auth = login(client, create(client, platform, "owner", "operacion"))
    other_rid, other = second_restaurant(client, platform)
    provider = install(client, DEFAULT)
    token = auth["Authorization"].removeprefix("Bearer ")

    with client.websocket_connect("/ws") as denied:
        denied.send_json({"token": token, "restaurantId": other_rid})
        with pytest.raises(WebSocketDisconnect) as error:
            denied.receive_json()
        assert error.value.code == 1008
    with client.websocket_connect("/ws") as live:
        live.send_json({"token": token, "restaurantId": "demo"})
        assert live.receive_json()["type"] == "connected"
        assert client.patch(BASE, json={"description": "Actualizado"}, headers=auth).status_code == 200
        assert live.receive_json()["entity"] == "profile"

    for path in (
        "",
        "/products",
        "/tables",
        "/orders",
        "/reservations",
        "/reports",
        "/mail",
        "/floor-layout",
        "/floor-state",
        "/page",
        "/page/history",
        "/zones",
        "/vision/source",
        "/vision/frames",
        "/vision/live",
        "/vision-events",
        "/vision/devices",
    ):
        assert client.get(BASE + path, headers=auth).status_code == 200, path
        assert client.get(other + path, headers=auth).status_code == 403, path

    for path, values in (
        ("/tables", {"label": "Extra", "seats": 2}),
        ("/products", {"name": "Té", "category": "Bebida", "priceCents": 2500}),
    ):
        assert client.post(BASE + path, headers=auth, json=values).status_code == 201
    assert client.put(BASE + "/floor-layout", headers=auth, json=layout_payload()).status_code == 200
    assert (
        client.post(
            BASE + "/zones",
            headers=auth,
            json={"tableId": "t1", "points": [[0.1, 0.1], [0.8, 0.1], [0.8, 0.8]]},
        ).status_code
        == 200
    )
    assert (
        client.put(
            BASE + "/vision/source", headers=auth, json={"kind": "frames", "label": "Prueba", "url": ""}
        ).status_code
        == 200
    )
    device = client.post(BASE + "/vision/devices", headers=auth, json={"name": "Cámara de prueba"})
    assert device.status_code == 201
    assert client.delete(BASE + "/vision/devices/" + device.json()["id"], headers=auth).status_code == 200

    order = client.post(
        BASE + "/orders", headers=auth, json={"tableId": "t1", "items": [{"productId": "p1", "quantity": 1}]}
    )
    assert order.status_code == 201
    for status in ("preparing", "ready", "served"):
        assert (
            client.patch(
                BASE + "/orders/" + order.json()["id"], headers=auth, json={"status": status}
            ).status_code
            == 200
        )
    assert client.post(BASE + "/reservations", headers=auth, json=booking()).status_code == 201

    page = {"projectData": {"pages": []}, "html": "<h1>Prueba</h1>", "css": ""}
    assert client.put(BASE + "/page", headers=auth, json=page).status_code == 200
    assert client.post(BASE + "/page/publish", headers=auth).status_code == 200
    versions = client.get(BASE + "/page/history", headers=auth).json()
    assert (
        client.post(BASE + "/page/history/" + versions[0]["id"] + "/restore", headers=auth).status_code == 200
    )
    assert client.post(other + "/page/ai/proposals", headers=auth, json=PAGE).status_code == 403
    assert client.post(BASE + "/page/ai/proposals", headers=auth, json=PAGE).status_code == 200
    assert len(provider.calls) == 1


def test_concurrent_owner_creation(client, headers):
    auth = headers("plataforma@demo.local")
    database = client.app.state.database
    start = Barrier(2, timeout=10)
    before_write = Barrier(2, timeout=10)
    connections = Queue()

    def synchronize(connection, _cursor, statement, *_args):
        if (database.engine.dialect.name == "postgresql" and statement.startswith("INSERT INTO users")) or (
            database.engine.dialect.name == "sqlite" and statement == "BEGIN IMMEDIATE"
        ):
            connections.put(id(connection.connection.driver_connection))
            before_write.wait()

    def post(suffix):
        start.wait()
        # Separate clients let both HTTP requests reach independent DB transactions.
        return TestClient(client.app).post(BASE + "/users", headers=auth, json=data("owner", suffix))

    event.listen(database.engine, "before_cursor_execute", synchronize)
    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(post, ("concurrente-a", "concurrente-b")))
    finally:
        event.remove(database.engine, "before_cursor_execute", synchronize)
    assert connections.qsize() == 2
    assert connections.get_nowait() != connections.get_nowait()
    assert sorted(response.status_code for response in responses) == [201, 409]
    conflict = next(response for response in responses if response.status_code == 409)
    assert conflict.json()["code"] == "conflict"
    assert "ya tiene un propietario activo" in conflict.json()["error"]
    team = client.get(BASE + "/users", headers=auth).json()
    assert sum(row["role"] == "owner" and row["active"] for row in team) == 1
    assert create(client, auth, "mesero", "despues-del-conflicto")["active"]


@pytest.fixture
def owner_migration_target(tmp_path, monkeypatch):
    url = "sqlite:///" + (tmp_path / "owner-upgrade.sqlite").as_posix()
    monkeypatch.setenv("DATABASE_URL", url)
    return Config(str(SERVICES_ROOT / "alembic.ini")), url


def test_owner_migration_preserves_legacy_data(owner_migration_target):
    config, url = owner_migration_target
    command.upgrade(config, "0006_money_cents")
    db = Database(url)
    try:
        with db.sessions.begin() as session:
            seed_demo(session)
            snapshot = select(User.id, User.restaurant_id, User.role, User.password_hash).order_by(User.id)
            before = session.execute(snapshot).all()
        command.upgrade(config, "head")
        command.check(config)
        assert ACTIVE_OWNER_INDEX in {index["name"] for index in inspect(db.engine).get_indexes("users")}
        with db.sessions.begin() as session:
            assert session.execute(snapshot).all() == before
            assert session.get(Table, "t1").restaurant_id == "demo"
            assert session.get(Product, "p1").price_cents == 12000
            assert session.get(RestaurantPage, "demo").draft_html

        command.downgrade(config, "0006_money_cents")
        assert ACTIVE_OWNER_INDEX not in {index["name"] for index in inspect(db.engine).get_indexes("users")}
        command.upgrade(config, "head")

        with db.sessions.begin() as session:
            for suffix, active in (("principal", True), ("historico", False)):
                session.add(
                    User(
                        restaurant_id="demo",
                        name=suffix,
                        email=f"{suffix}@example.test",
                        role="owner",
                        password_hash="unused-test-hash",
                        active=active,
                    )
                )
        with pytest.raises(IntegrityError), db.sessions.begin() as session:
            session.add(
                User(
                    restaurant_id="demo",
                    name="Duplicado",
                    email="duplicado@example.test",
                    role="owner",
                    password_hash="unused-test-hash",
                    active=True,
                )
            )

        command.downgrade(config, "0007_restaurant_owner")
        with pytest.raises(RuntimeError, match="Downgrade bloqueado"):
            command.downgrade(config, "0006_money_cents")
        with db.sessions.begin() as session:
            active = session.scalar(select(User).where(User.role == "owner", User.active.is_(True)))
            active.active = False
        with pytest.raises(RuntimeError, match="Downgrade bloqueado"):
            command.downgrade(config, "0006_money_cents")
        with db.engine.connect() as connection:
            assert MigrationContext.configure(connection).get_current_revision() == "0007_restaurant_owner"
        assert ACTIVE_OWNER_INDEX in {index["name"] for index in inspect(db.engine).get_indexes("users")}
    finally:
        db.engine.dispose()
