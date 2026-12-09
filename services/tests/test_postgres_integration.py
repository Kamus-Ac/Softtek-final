"""Opt-in integration tests against migrated, isolated PostgreSQL schemas."""

import os
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from queue import Queue
from time import monotonic, sleep
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError, IntegrityError, SQLAlchemyError
from sqlalchemy.schema import CreateSchema, DropSchema
from starlette.websockets import WebSocketDisconnect
from test_catalog import test_platform_and_team_boundaries as test_platform_and_team_boundaries
from test_catalog import (
    test_retiring_a_table_preserves_order_and_reservation_history as test_retiring_a_table_preserves_order_and_reservation_history,
)
from test_provisioning import run_cli as run_cli
from test_provisioning import (
    test_admin_bootstrap_hash_login_and_duplicate_protection as test_admin_bootstrap_hash_login_and_duplicate_protection,
)
from test_provisioning import (
    test_bootstrap_never_promotes_an_existing_customer as test_bootstrap_never_promotes_an_existing_customer,
)
from test_provisioning import (
    test_bootstrap_rejects_invalid_credentials as test_bootstrap_rejects_invalid_credentials,
)
from test_provisioning import (
    test_market_demo_guards_request_size_rate_and_auth_cache as test_market_demo_guards_request_size_rate_and_auth_cache,
)
from test_provisioning import (
    test_public_demo_is_explicit_public_and_non_destructive as test_public_demo_is_explicit_public_and_non_destructive,
)
from test_provisioning import (
    test_reservation_token_is_private_and_legacy_queries_still_work as test_reservation_token_is_private_and_legacy_queries_still_work,
)
from test_pwa_upgrade import (
    test_legacy_pwa_upgrade_preserves_data_and_owner_constraint as test_legacy_pwa_upgrade_preserves_data_and_owner_constraint,
)
from test_team import (
    test_concurrent_owner_creation as test_concurrent_owner_creation,
)
from test_team import (
    test_last_manager_requires_an_active_administrator as test_last_manager_requires_an_active_administrator,
)
from test_team import (
    test_local_team_hierarchy as test_local_team_hierarchy,
)
from test_team import (
    test_owner_inherits_restaurant_operations as test_owner_inherits_restaurant_operations,
)
from test_team import (
    test_owner_migration_preserves_legacy_data as test_owner_migration_preserves_legacy_data,
)
from test_team import (
    test_platform_owner_provisioning as test_platform_owner_provisioning,
)
from test_vision_device import (
    test_ingest_open_dedup_conflict_close_and_stale_protection as test_ingest_open_dedup_conflict_close_and_stale_protection,
)
from test_workflows import (
    booking,
)
from test_workflows import (
    test_concurrent_reservations_only_allocate_once as test_concurrent_reservations_only_allocate_once,
)
from test_workflows import test_customer_isolation_and_scope as test_customer_isolation_and_scope
from test_workflows import test_logout_revokes_session_and_roles as test_logout_revokes_session_and_roles
from test_workflows import test_order_kitchen_checkout_and_prices as test_order_kitchen_checkout_and_prices
from test_workflows import (
    test_page_draft_publish_history_and_validation as test_page_draft_publish_history_and_validation,
)
from test_workflows import (
    test_reservation_conflict_mail_and_cancel as test_reservation_conflict_mail_and_cancel,
)
from test_zomak_ai import (
    test_accepts_local_anchor_existing_asset_and_css_without_external_loads as test_accepts_local_anchor_existing_asset_and_css_without_external_loads,
)
from test_zomak_ai import (
    test_ai_optional_preserves_health_and_manual_editor as test_ai_optional_preserves_health_and_manual_editor,
)
from test_zomak_ai import (
    test_authorization_and_restaurant_isolation as test_authorization_and_restaurant_isolation,
)
from test_zomak_ai import (
    test_bounds_and_private_input as test_bounds_and_private_input,
)
from test_zomak_ai import (
    test_component_widget_stays_in_scope_and_avoids_existing_ids as test_component_widget_stays_in_scope_and_avoids_existing_ids,
)
from test_zomak_ai import (
    test_concurrent_limit_does_not_block_health_or_other_routes as test_concurrent_limit_does_not_block_health_or_other_routes,
)
from test_zomak_ai import (
    test_distinguishes_unsafe_content_and_unsupported_markup as test_distinguishes_unsafe_content_and_unsupported_markup,
)
from test_zomak_ai import (
    test_existing_widget_requires_its_original_slot as test_existing_widget_requires_its_original_slot,
)
from test_zomak_ai import (
    test_global_daily_limit_counts_failures_and_expires as test_global_daily_limit_counts_failures_and_expires,
)
from test_zomak_ai import (
    test_global_minute_limit_across_users_and_restaurants as test_global_minute_limit_across_users_and_restaurants,
)
from test_zomak_ai import (
    test_provider_error_status_without_retries as test_provider_error_status_without_retries,
)
from test_zomak_ai import (
    test_provider_finish_reasons_and_attempts as test_provider_finish_reasons_and_attempts,
)
from test_zomak_ai import (
    test_rejects_invalid_output as test_rejects_invalid_output,
)
from test_zomak_ai import (
    test_repair_respects_remaining_quota as test_repair_respects_remaining_quota,
)
from test_zomak_ai import (
    test_repair_uses_remaining_time_of_single_deadline as test_repair_uses_remaining_time_of_single_deadline,
)
from test_zomak_ai import (
    test_repair_with_both_public_demo_drafts as test_repair_with_both_public_demo_drafts,
)
from test_zomak_ai import (
    test_repairs_redesign_with_existing_id_used_on_different_tag as test_repairs_redesign_with_existing_id_used_on_different_tag,
)
from test_zomak_ai import (
    test_two_invalid_proposals_stop_and_keep_draft as test_two_invalid_proposals_stop_and_keep_draft,
)
from test_zomak_ai import (
    test_user_limit_is_shared_across_restaurants as test_user_limit_is_shared_across_restaurants,
)
from test_zomak_ai import (
    test_uses_unsaved_layout_and_catalogue_without_sending_private_copy as test_uses_unsaved_layout_and_catalogue_without_sending_private_copy,
)

from restaurant_backend import cli
from restaurant_backend.api.main import create_app
from restaurant_backend.core.config import SERVICES_ROOT, Settings
from restaurant_backend.core.errors import DomainError
from restaurant_backend.database.models import Product, Reservation, RestaurantPage, Table
from restaurant_backend.database.seed import seed_demo
from restaurant_backend.schemas.inputs import Booking
from restaurant_backend.services import reservations


def local_test_url(value):
    try:
        url = make_url(value)
    except (ArgumentError, ValueError):
        raise ValueError("Usa una URL PostgreSQL de pruebas válida") from None
    if (
        url.drivername != "postgresql+psycopg"
        or url.host != "127.0.0.1"
        or not url.port
        or not re.fullmatch(r"zomak_test_[a-z0-9_]{1,50}", url.database or "")
        or url.query
    ):
        raise ValueError("Usa postgres local en 127.0.0.1 con una base zomak_test_* y sin parámetros de URL")
    return url


@pytest.fixture(scope="module")
def postgres_test_database():
    value = os.environ.get("ZOMAK_TEST_POSTGRES_URL")
    if not value:
        pytest.skip("Configura ZOMAK_TEST_POSTGRES_URL para probar PostgreSQL real")
    try:
        url = local_test_url(value)
    except ValueError as error:
        pytest.fail(str(error), pytrace=False)
    engine = create_engine(url, connect_args={"connect_timeout": 3})
    try:
        with engine.connect() as connection:
            name = connection.scalar(text("SELECT current_database()"))
            public_empty = connection.scalar(
                text("SELECT count(*) = 0 FROM pg_tables WHERE schemaname = 'public'")
            )
            assert name == url.database and public_empty, "Usa una base de pruebas con public vacío"
        yield url, engine
    except SQLAlchemyError:
        pytest.fail("No se pudo conectar a la base local de pruebas", pytrace=False)
    finally:
        engine.dispose()


@pytest.fixture
def owner_migration_target(postgres_test_database, monkeypatch):
    url, engine = postgres_test_database
    schema = f"dep03_{uuid4().hex}"
    with engine.begin() as connection:
        connection.execute(CreateSchema(schema))
    try:
        schema_url = url.set(query={"options": f"-csearch_path={schema}"}).render_as_string(
            hide_password=False
        )
        monkeypatch.setenv("DATABASE_URL", schema_url)
        monkeypatch.setenv("ENVIRONMENT", "test")
        monkeypatch.setenv("INITIALIZE_TEST_DATABASE", "false")
        monkeypatch.setenv("GEMINI_API_KEY", "")
        yield Config(str(SERVICES_ROOT / "alembic.ini")), schema_url
    finally:
        with engine.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True))


@pytest.fixture
def empty_client(owner_migration_target):
    config, _ = owner_migration_target
    command.upgrade(config, "head")
    app = create_app(Settings(_env_file=None, gemini_api_key=None))
    with TestClient(app) as test_client:
        assert test_client.get("/health").json()["database"] == "postgresql"
        assert test_client.get("/ready").status_code == 200
        with app.state.database.sessions.begin() as db:
            assert db.scalar(select(func.count()).select_from(Table)) == 0
        yield test_client


@pytest.fixture
def client(empty_client):
    with empty_client.app.state.database.sessions.begin() as db:
        seed_demo(db)
    return empty_client


def test_production_keeps_legacy_seed_disabled_and_allows_explicit_public_demo(
    empty_client, run_cli, monkeypatch
):
    settings = Settings(
        _env_file=None,
        environment="production",
        gemini_api_key=None,
        initialize_test_database=False,
        database_url=empty_client.app.state.settings.database_url,
        public_origin="https://publica.example.org",
        cors_origins=["https://gestion.example.org"],
    )
    monkeypatch.setattr(cli, "Settings", lambda: settings)
    with TestClient(create_app(settings)) as production:
        assert production.get("/ready").status_code == 200
        assert production.get("/public/restaurants").json() == []
        with pytest.raises(WebSocketDisconnect) as exc:
            with production.websocket_connect("/ws") as socket:
                socket.receive_json()
        assert exc.value.code == 1008
        with pytest.raises(SystemExit, match="fuera de desarrollo/pruebas"):
            run_cli("seed-demo")
        run_cli("seed-public-demo", "--confirm-demo")
        assert len(production.get("/public/restaurants").json()) == 2


@pytest.mark.parametrize(
    "url",
    [
        "postgresql+psycopg://127.0.0.1:5433/zomak_dev",
        "postgresql+psycopg://192.0.2.1:5433/zomak_test_example",
        "postgresql+psycopg://127.0.0.1:5433/zomak_test_example?dbname=zomak_dev",
        "sqlite:///:memory:",
    ],
)
def test_postgres_target_rejects_development_and_remote_urls(url):
    with pytest.raises(ValueError, match="base zomak_test_"):
        local_test_url(url)


@pytest.mark.parametrize("price", [10_001, 2_147_483_648])
def test_postgres_round_trip_utc_cents_and_editor(client, headers, price):
    api = "/api/restaurants/demo"
    manager = headers()
    saved = {
        "projectData": {"pages": [{"component": "<h1>Menú de México</h1>"}]},
        "html": "<h1>Menú de México</h1>",
        "css": "h1 { color: rebeccapurple; }",
    }
    assert client.put(api + "/page", headers=manager, json=saved).status_code == 200
    assert client.post(api + "/page/publish", headers=manager).status_code == 200
    for key, value in saved.items():
        assert client.get(api + "/page", headers=manager).json()[key] == value

    response = client.post(
        api + "/products", headers=manager, json={"name": "Té", "category": "Bebida", "priceCents": price}
    )
    assert response.status_code == 201
    product_id = response.json()["id"]
    order = client.post(
        api + "/orders",
        headers=manager,
        json={
            "tableId": "t1",
            "items": [{"productId": product_id, "quantity": 3}],
        },
    )
    assert order.status_code == 201
    assert order.json()["totalCents"] == price * 3
    slot = booking(tableId="t4")
    availability = client.get(
        "/public/restaurants/casa-demo/availability",
        params={key: slot[key] for key in ("date", "time", "guests")},
    )
    assert availability.status_code == 200
    assert "t4" in {table["id"] for table in availability.json()}
    reserved = client.post("/public/restaurants/casa-demo/reservations", json=slot)
    assert reserved.status_code == 201
    assert reserved.json()["startsAt"].endswith("Z")
    with client.app.state.database.sessions() as db:
        assert db.get(Product, product_id).price_cents == price
        assert db.get(RestaurantPage, "demo").published_css == saved["css"]
        row = db.get(Reservation, reserved.json()["id"])
        assert row.starts_at.utcoffset() == timedelta(0)


def test_postgres_integrity_rollback_keeps_the_session_usable(client):
    with client.app.state.database.sessions() as db:
        db.add(Table(restaurant_id="missing", label="Mesa de prueba", seats=2))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        assert db.get(Table, "t1").restaurant_id == "demo"


@pytest.mark.parametrize("second_time", ["14:00", "14:30"])
def test_postgres_reservations_wait_on_real_row_lock(client, second_time):
    state = client.app.state
    pids = Queue()

    def competing_reservation():
        with state.database.sessions.begin() as db:
            db.execute(text("SET LOCAL lock_timeout = '8s'"))
            pids.put(db.scalar(text("SELECT pg_backend_pid()")))
            reservations.reserve(
                db, "demo", Booking.model_validate(booking(time=second_time)), state.settings
            )

    with ThreadPoolExecutor(max_workers=1) as workers:
        with state.database.sessions.begin() as first:
            first_pid = first.scalar(text("SELECT pg_backend_pid()"))
            assert first.scalar(text("SHOW transaction_isolation")) == "read committed"
            reservations.reserve(first, "demo", Booking.model_validate(booking()), state.settings)
            pending = workers.submit(competing_reservation)
            second_pid = pids.get(timeout=5)
            assert second_pid != first_pid
            deadline = monotonic() + 5
            while monotonic() < deadline:
                blockers = first.scalar(text("SELECT pg_blocking_pids(:pid)"), {"pid": second_pid})
                if first_pid in blockers:
                    break
                sleep(0.02)
            else:
                pytest.fail("La segunda conexión no esperó el bloqueo de la primera")
        with pytest.raises(DomainError) as conflict:
            pending.result(timeout=5)
        assert conflict.value.status == 409

    with state.database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(Reservation)) == 1
