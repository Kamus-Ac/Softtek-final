import sys
from datetime import UTC, datetime, timedelta
from secrets import token_urlsafe
from urllib.parse import urlsplit

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from restaurant_backend import cli
from restaurant_backend.api.main import RateLimiter, create_app
from restaurant_backend.core.config import Settings
from restaurant_backend.core.security import password_matches
from restaurant_backend.database.models import (
    Base,
    MailOutbox,
    Product,
    Restaurant,
    Table,
    User,
    VisionDevice,
)

ADMIN_EMAIL = "operator@example.org"


@pytest.fixture
def empty_client(tmp_path):
    settings = Settings(
        _env_file=None,
        database_url="sqlite:///" + (tmp_path / "bootstrap.sqlite").as_posix(),
        environment="test",
        gemini_api_key=None,
        initialize_test_database=False,
    )
    app = create_app(settings)
    Base.metadata.create_all(app.state.database.engine)
    with TestClient(app) as client:
        yield client


@pytest.fixture
def run_cli(empty_client, monkeypatch):
    monkeypatch.setattr(cli, "Settings", lambda: empty_client.app.state.settings)

    def run(*args, password=None):
        monkeypatch.setattr(sys, "argv", ["restaurant-services", *args])
        if password is not None:
            monkeypatch.setattr(cli, "getpass", lambda _prompt: password)
        cli.main()

    return run


def create_admin(run_cli, email=ADMIN_EMAIL, password=None):
    password = token_urlsafe(24) if password is None else password
    run_cli("bootstrap-admin", "--name", "Operador de prueba", "--email", email, password=password)
    return password


def test_admin_bootstrap_hash_login_and_duplicate_protection(empty_client, run_cli, capsys):
    password = create_admin(run_cli)
    assert empty_client.app.state.database.engine.hide_parameters
    assert password not in capsys.readouterr().out
    login = empty_client.post("/api/auth/login", json={"email": ADMIN_EMAIL, "password": password})
    assert login.status_code == 200
    assert login.json()["user"]["role"] == "platform_admin"
    assert login.headers["cache-control"] == "no-store"
    with empty_client.app.state.database.sessions() as db:
        stored = db.scalar(select(User))
        original_hash = stored.password_hash
        assert original_hash.startswith("$argon2") and password_matches(password, original_hash)
    for email in (ADMIN_EMAIL.upper(), "another@example.org"):
        with pytest.raises(SystemExit):
            create_admin(run_cli, email)
    with empty_client.app.state.database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(User)) == 1
        assert db.scalar(select(User)).password_hash == original_hash


def test_bootstrap_never_promotes_an_existing_customer(empty_client, run_cli):
    password = token_urlsafe(24)
    response = empty_client.post(
        "/api/auth/register", json={"name": "Cliente de prueba", "email": ADMIN_EMAIL, "password": password}
    )
    assert response.status_code == 200
    with pytest.raises(SystemExit):
        create_admin(run_cli, ADMIN_EMAIL.upper())
    with empty_client.app.state.database.sessions() as db:
        stored = db.scalar(select(User))
        assert stored.role == "customer" and password_matches(password, stored.password_hash)


@pytest.mark.parametrize(
    ("email", "password"),
    [
        (ADMIN_EMAIL, ""),
        (ADMIN_EMAIL, "short"),
        ("bad-email", "x" * 20),
        (ADMIN_EMAIL, " x" * 20),
    ],
)
def test_bootstrap_rejects_invalid_credentials(empty_client, run_cli, email, password):
    with pytest.raises(SystemExit):
        create_admin(run_cli, email, password)
    with empty_client.app.state.database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(User)) == 0


def test_public_demo_is_explicit_public_and_non_destructive(empty_client, run_cli):
    with pytest.raises(SystemExit):
        run_cli("seed-public-demo")
    assert empty_client.get("/public/restaurants").json() == []
    run_cli("seed-public-demo", "--confirm-demo")
    directory = empty_client.get("/public/restaurants").json()
    assert len(directory) == 2 and all("Demo" in restaurant["name"] for restaurant in directory)
    restaurant = directory[0]
    path = "/public/restaurants/" + restaurant["slug"]
    assert "ficticio" in empty_client.get(path + "/page").json()["html"]
    date = (datetime.now(UTC) + timedelta(days=1)).date().isoformat()
    available = empty_client.get(path + "/availability", params={"date": date, "time": "14:00", "guests": 2})
    assert available.status_code == 200 and len(available.json()) == 3
    db_factory = empty_client.app.state.database.sessions
    with db_factory.begin() as db:
        assert db.scalar(select(func.count()).select_from(User)) == 0
        assert db.scalar(select(func.count()).select_from(VisionDevice)) == 0
        changed = db.get(Restaurant, restaurant["id"])
        changed.name, changed.slug = "Nombre editado", "slug-editado"
        db.scalar(select(Product).where(Product.restaurant_id == changed.id).limit(1)).price_cents = 12345
    run_cli("seed-public-demo", "--confirm-demo")
    with db_factory() as db:
        assert db.scalar(select(func.count()).select_from(Restaurant)) == 2
        assert db.scalar(select(func.count()).select_from(Table)) == 6
        assert db.scalar(select(func.count()).select_from(Product)) == 4
        assert db.get(Restaurant, restaurant["id"]).slug == "slug-editado"
        assert db.scalar(select(Product).where(Product.price_cents == 12345)) is not None


def test_reservation_token_is_private_and_legacy_queries_still_work(empty_client, run_cli):
    password = create_admin(run_cli)
    run_cli("seed-public-demo", "--confirm-demo")
    tomorrow = (datetime.now(UTC) + timedelta(days=1)).date().isoformat()
    response = empty_client.post(
        "/public/restaurants/zomak-demo-terraza/reservations",
        json={
            "date": tomorrow,
            "time": "14:00",
            "guests": 2,
            "name": "Cliente de prueba",
            "email": "guest@example.org",
            "consent": True,
        },
    )
    assert response.status_code == 201 and response.headers["cache-control"] == "no-store"
    booking = response.json()
    token = booking["token"]
    address = urlsplit(booking["confirmationUrl"])
    assert not address.query and address.fragment == f"token={token}"
    assert "email" not in booking
    path = f"/public/reservations/{booking['id']}"
    assert empty_client.get(path).status_code == 404
    for confirmation in (
        empty_client.get(path, headers={"X-Reservation-Token": token}),
        empty_client.get(path, params={"token": token}),
    ):
        assert confirmation.status_code == 200
        assert confirmation.headers["cache-control"] == "no-store"
        assert confirmation.headers["referrer-policy"] == "no-referrer"
        assert "email" not in confirmation.json() and token not in confirmation.text
    with empty_client.app.state.database.sessions.begin() as db:
        outbox = db.scalar(select(MailOutbox))
        assert token not in outbox.body
        rid = outbox.restaurant_id
        outbox.body = f"Enlace anterior: https://example.org/reserva/{booking['id']}?token={token}"
    login = empty_client.post("/api/auth/login", json={"email": ADMIN_EMAIL, "password": password})
    mail = empty_client.get(
        f"/api/restaurants/{rid}/mail", headers={"Authorization": "Bearer " + login.json()["accessToken"]}
    )
    assert mail.status_code == 200 and token not in mail.text
    assert empty_client.post(path + "/cancel", json={"token": token}).json()["status"] == "cancelled"


def test_market_demo_guards_request_size_rate_and_auth_cache(empty_client):
    empty_client.app.state.rate = RateLimiter(production=True)
    response = empty_client.post("/api/auth/login", content=iter([b"a" * 1_100_000] * 2))
    assert response.status_code == 413
    for _ in range(20):
        response = empty_client.post("/api/auth/login", json={"email": ADMIN_EMAIL, "password": "invalid"})
        assert response.status_code == 401 and response.headers["cache-control"] == "no-store"
    response = empty_client.post("/api/auth/login", json={"email": ADMIN_EMAIL, "password": "invalid"})
    assert response.status_code == 429 and response.headers["retry-after"] == "600"
