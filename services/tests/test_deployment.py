import sys
from threading import Event
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy.exc import OperationalError
from starlette.websockets import WebSocketDisconnect

from restaurant_backend import cli
from restaurant_backend.api import main
from restaurant_backend.core.config import Settings


@pytest.fixture
def production_env(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://db.example.invalid/restaurant")
    monkeypatch.setenv("PUBLIC_ORIGIN", "https://publica.example.invalid")
    monkeypatch.setenv("CORS_ORIGINS", '["https://gestion.example.invalid"]')
    monkeypatch.setenv("INITIALIZE_TEST_DATABASE", "false")
    monkeypatch.setenv("PORT", "8080")
    monkeypatch.delenv("FORWARDED_ALLOW_IPS", raising=False)
    monkeypatch.setattr(cli, "Settings", lambda: Settings(_env_file=None))


def test_development_uses_sqlite_by_default(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    settings = Settings(_env_file=None, environment="development", initialize_test_database=False)
    assert settings.database_url.startswith("sqlite:///")


@pytest.mark.parametrize("name", ["DATABASE_URL", "CORS_ORIGINS", "PUBLIC_ORIGIN"])
def test_production_requires_explicit_settings(production_env, monkeypatch, name):
    monkeypatch.delenv(name)
    with pytest.raises(ValidationError, match=name):
        Settings(_env_file=None)


@pytest.mark.parametrize("url", ["sqlite:///:memory:", "postgresql:///", ""])
def test_production_rejects_non_hosted_database(production_env, url):
    with pytest.raises(ValidationError, match="DATABASE_URL"):
        Settings(_env_file=None, database_url=url)


def test_production_disallows_test_initialization(production_env):
    with pytest.raises(ValidationError, match="INITIALIZE_TEST_DATABASE"):
        Settings(_env_file=None, initialize_test_database=True)


@pytest.mark.parametrize(
    "origins",
    [
        [],
        ["*"],
        ["null"],
        ["https://*.example.invalid"],
        ["https://gestion.example.invalid/path"],
        ["https://user@gestion.example.invalid"],
        ["https://gestion.example.invalid?query"],
        ["https://gestion.example.invalid/"],
    ],
)
def test_production_rejects_invalid_cors_origins(production_env, origins):
    with pytest.raises(ValidationError, match="CORS_ORIGINS"):
        Settings(_env_file=None, cors_origins=origins)


def test_invalid_startup_settings_do_not_print_connection_credentials(production_env, monkeypatch, capsys):
    monkeypatch.setenv("DATABASE_URL", "postgresql://user:private-test-value@db.example.invalid:bad/db")
    monkeypatch.setattr(sys, "argv", ["restaurant-services", "serve"])

    with pytest.raises(SystemExit) as exc:
        cli.main()

    assert exc.value.code == 2
    error = capsys.readouterr().err
    assert "DATABASE_URL" in error
    assert "private-test-value" not in error


def test_production_factory_starts_without_gemini_or_database_writes(production_env, monkeypatch):
    settings = Settings(_env_file=None, gemini_api_key=None)
    seed = Mock(side_effect=AssertionError("unexpected seed"))
    monkeypatch.setattr(main, "seed_demo", seed)
    app = main.create_app(settings)
    connect = Mock(side_effect=AssertionError("unexpected connection"))
    monkeypatch.setattr(app.state.database.engine, "connect", connect)

    with TestClient(app) as client:
        assert client.get("/health").json() == {
            "status": "ok",
            "version": "0.3.0",
            "database": "postgresql",
            "backend": "python-fastapi",
            "vision": "guided-demo",
            "email": "demo-outbox",
        }
        accepted = client.get("/health", headers={"Origin": "https://gestion.example.invalid"})
        assert accepted.headers["access-control-allow-origin"] == "https://gestion.example.invalid"
        rejected = client.get("/health", headers={"Origin": "https://other.example.invalid"})
        assert "access-control-allow-origin" not in rejected.headers
        with pytest.raises(WebSocketDisconnect) as exc:
            with client.websocket_connect(
                "/ws", headers={"Origin": "https://other.example.invalid"}
            ) as socket:
                socket.receive_json()
        assert exc.value.code == 1008
    seed.assert_not_called()
    connect.assert_not_called()


def test_production_serve_uses_hosting_port_and_single_worker(production_env, monkeypatch):
    monkeypatch.setenv("WEB_CONCURRENCY", "4")
    monkeypatch.setattr(sys, "argv", ["restaurant-services", "serve"])
    run = Mock()
    monkeypatch.setattr(cli.uvicorn, "run", run)

    cli.main()

    run.assert_called_once_with(
        "restaurant_backend.api.main:create_app",
        factory=True,
        host="0.0.0.0",
        port=8080,
        workers=1,
        reload=False,
        reload_dirs=None,
        ws_max_size=8192,
        access_log=False,
        log_level="info",
        proxy_headers=False,
        forwarded_allow_ips="",
    )


@pytest.mark.parametrize(
    ("port", "proxies", "flags", "message"),
    [
        (None, "", [], "PORT"),
        ("65536", "", [], "PORT"),
        ("8080", "*", [], "FORWARDED_ALLOW_IPS"),
        ("8080", "0.0.0.0/0", [], "FORWARDED_ALLOW_IPS"),
        ("8080", "", ["--reload"], "--reload"),
    ],
)
def test_production_rejects_unsafe_server_options(
    production_env, monkeypatch, capsys, port, proxies, flags, message
):
    if port is None:
        monkeypatch.delenv("PORT")
    else:
        monkeypatch.setenv("PORT", port)
    monkeypatch.setenv("FORWARDED_ALLOW_IPS", proxies)
    monkeypatch.setattr(sys, "argv", ["restaurant-services", "serve", *flags])
    run = Mock()
    monkeypatch.setattr(cli.uvicorn, "run", run)

    with pytest.raises(SystemExit) as exc:
        cli.main()

    assert exc.value.code == 2
    assert message in capsys.readouterr().err
    run.assert_not_called()


def test_production_accepts_explicit_proxy_addresses(production_env, monkeypatch):
    proxies = "192.0.2.10,2001:db8::/64"
    monkeypatch.setenv("FORWARDED_ALLOW_IPS", proxies)
    monkeypatch.setattr(sys, "argv", ["restaurant-services", "serve"])
    run = Mock()
    monkeypatch.setattr(cli.uvicorn, "run", run)

    cli.main()

    assert run.call_args.kwargs["proxy_headers"] is True
    assert run.call_args.kwargs["forwarded_allow_ips"] == proxies


def test_local_serve_keeps_loopback_and_reload(monkeypatch):
    monkeypatch.setattr(
        cli,
        "Settings",
        lambda: Settings(_env_file=None, environment="development", initialize_test_database=False),
    )
    monkeypatch.setenv("PORT", "8080")
    monkeypatch.setattr(sys, "argv", ["restaurant-services", "serve", "--reload"])
    run = Mock()
    monkeypatch.setattr(cli.uvicorn, "run", run)

    cli.main()

    assert run.call_args.kwargs["host"] == "127.0.0.1"
    assert run.call_args.kwargs["port"] == 3150
    assert run.call_args.kwargs["reload"] is True


def test_readiness_accepts_an_initialized_database_and_releases_connection(client):
    response = client.get("/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ready"}
    assert client.app.state.database.engine.pool.checkedout() == 0


def test_readiness_returns_503_without_exposing_database_error(client, monkeypatch):
    monkeypatch.setattr(
        client.app.state.database.engine,
        "connect",
        Mock(side_effect=OperationalError(None, None, RuntimeError("internal connection details"))),
    )
    response = client.get("/ready")
    assert response.status_code == 503
    assert response.json() == {"status": "not_ready"}
    assert client.get("/health").status_code == 200


def test_readiness_rejects_database_without_schema(tmp_path):
    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="sqlite:///" + (tmp_path / "empty.sqlite").as_posix(),
        initialize_test_database=False,
    )
    with TestClient(main.create_app(settings)) as client:
        response = client.get("/ready")
        assert response.status_code == 503
        assert response.json() == {"status": "not_ready"}
        assert client.app.state.database.engine.pool.checkedout() == 0


def test_readiness_detects_missing_mapped_column(client):
    with client.app.state.database.engine.begin() as connection:
        connection.exec_driver_sql("ALTER TABLE restaurants RENAME COLUMN name TO old_name")
    assert client.get("/ready").status_code == 503


def test_readiness_times_out_without_starting_another_probe(client, monkeypatch):
    pause = Event()
    probe = Mock(side_effect=lambda _tables: pause.wait(1))
    monkeypatch.setattr(main, "READINESS_TIMEOUT_SECONDS", 0.05)
    monkeypatch.setattr(client.app.state.database, "has_schema", probe)
    try:
        assert client.get("/ready").status_code == 503
        assert client.get("/ready").status_code == 503
        probe.assert_called_once()
    finally:
        pause.set()
