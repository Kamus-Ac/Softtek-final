from alembic import command
from alembic.config import Config
from sqlalchemy import inspect

from restaurant_backend.core.config import SERVICES_ROOT
from restaurant_backend.database.session import Database

BASE = "/api/restaurants/demo"


def test_platform_and_team_boundaries(client, headers):
    manager, platform = headers(), headers("plataforma@demo.local")
    profile = {"name": "Segundo", "slug": "segundo-local", "city": "Puebla"}
    assert client.post("/api/restaurants", headers=manager, json=profile).status_code == 403
    response = client.post("/api/restaurants", headers=platform, json=profile)
    assert response.status_code == 201, response.text
    other = "/api/restaurants/" + response.json()["id"]
    assert client.get(other + "/tables", headers=manager).status_code == 403
    created = client.post(other + "/tables", headers=platform, json={"label": "Mesa privada", "seats": 2})
    assert created.status_code == 201
    assert (
        client.post(
            BASE + "/orders",
            headers=manager,
            json={"tableId": created.json()["id"], "items": [{"productId": "p1", "quantity": 1}]},
        ).status_code
        == 404
    )
    invalid = {
        "name": "Usuario",
        "email": "usuario@demo.local",
        "password": "demo1234",
        "role": "platform_admin",
    }
    assert client.post(BASE + "/users", headers=manager, json=invalid).status_code == 403
    invalid["role"] = "mesero"
    assert client.post(BASE + "/users", headers=manager, json=invalid).status_code == 201
    assert (
        client.patch(BASE, headers=manager, json={"openingTime": "20:00", "closingTime": "09:00"}).status_code
        == 400
    )


def test_retiring_a_table_preserves_order_and_reservation_history(client, headers):
    manager = headers()
    table = client.post(BASE + "/tables", headers=manager, json={"label": "Histórica", "seats": 2}).json()
    order = client.post(
        BASE + "/orders",
        headers=manager,
        json={"tableId": table["id"], "items": [{"productId": "p1", "quantity": 1}]},
    ).json()
    for status in ["preparing", "ready", "served"]:
        assert (
            client.patch(
                BASE + "/orders/" + order["id"], headers=manager, json={"status": status}
            ).status_code
            == 200
        )
    assert client.post(BASE + "/tables/" + table["id"] + "/checkout", headers=manager).status_code == 200
    assert client.delete(BASE + "/tables/" + table["id"], headers=manager).status_code == 200
    assert client.get(BASE + "/orders", headers=manager).status_code == 200
    assert client.get(BASE + "/orders", headers=manager).json()[0]["tableLabel"] == "Histórica"
    assert all(row["id"] != table["id"] for row in client.get(BASE + "/tables", headers=manager).json())


def test_migrations_upgrade_and_downgrade_empty_database(tmp_path, monkeypatch):
    url = "sqlite:///" + (tmp_path / "migrations.sqlite").as_posix()
    monkeypatch.setenv("DATABASE_URL", url)
    config = Config(str(SERVICES_ROOT / "alembic.ini"))
    command.upgrade(config, "head")
    database = Database(url)
    assert {"restaurants", "users", "reservations", "vision_events"}.issubset(
        inspect(database.engine).get_table_names()
    )
    database.engine.dispose()
    command.downgrade(config, "base")
    database = Database(url)
    assert inspect(database.engine).get_table_names() == ["alembic_version"]
    database.engine.dispose()
