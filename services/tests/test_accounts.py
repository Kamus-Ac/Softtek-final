import json
from concurrent.futures import ThreadPoolExecutor

from sqlalchemy import select

from restaurant_backend.core.config import REPOSITORY_ROOT
from restaurant_backend.database.models import TableVisit
from restaurant_backend.modules.floor.models import TableControl
from restaurant_backend.modules.ordering.accounts_schemas import AccountsInput, TransferInput

BASE = "/api/restaurants/demo"


def create(client, auth, quantity=2):
    response = client.post(
        BASE + "/orders",
        headers=auth,
        json={
            "tableId": "t1",
            "items": [{"productId": "p1", "quantity": quantity}],
        },
    )
    assert response.status_code == 201, response.text
    order = response.json()
    return order, BASE + "/floor-visits/" + order["visitId"] + "/accounts"


def split(view):
    item = view["lines"][0]["id"]
    return {
        "expectedRevision": view["revision"],
        "expectedOrdersToken": view["ordersToken"],
        "reason": "Cada comensal paga su platillo",
        "accounts": [
            {"id": "ana", "label": "Ana", "lines": [{"itemId": item, "quantity": 1}]},
            {"id": "luis", "label": "Luis", "lines": [{"itemId": item, "quantity": 1}]},
        ],
    }


def test_split_and_join_keep_quantities_prices_orders_and_audit(client, headers):
    auth = headers()
    order, url = create(client, auth)
    current = client.get(url, headers=auth).json()
    response = client.put(url, headers=auth, json=split(current))
    assert response.status_code == 200, response.text
    saved = response.json()
    assert [account["totalCents"] for account in saved["accounts"]] == [12000, 12000]
    assert saved["totalCents"] == order["totalCents"] == 24000
    assert saved["revision"] == 1 and saved["events"][0]["actorName"] == "Gerente Demo"
    assert client.get(BASE + "/orders", headers=auth).json() == [order]
    data = split(saved)
    data["accounts"] = [
        {"id": "main", "label": "Juntos", "lines": [{"itemId": order["items"][0]["id"], "quantity": 2}]}
    ]
    joined = client.put(url, headers=auth, json=data).json()
    assert joined["revision"] == 2 and joined["accounts"][0]["totalCents"] == 24000
    assert len(joined["events"]) == 2


def test_allocations_reject_double_missing_foreign_and_invalid_units(client, headers):
    auth = headers()
    _, url = create(client, auth)
    current = client.get(url, headers=auth).json()
    for quantity in (0, 3):
        data = split(current)
        data["accounts"][1]["lines"] = (
            [] if quantity == 0 else [{"itemId": current["lines"][0]["id"], "quantity": quantity}]
        )
        assert client.put(url, headers=auth, json=data).status_code == 400
    data = split(current)
    data["accounts"][0]["lines"][0]["itemId"] = "foreign-item"
    assert client.put(url, headers=auth, json=data).status_code == 409
    for quantity in (True, 1.5, -1):
        data = split(current)
        data["accounts"][0]["lines"][0]["quantity"] = quantity
        assert client.put(url, headers=auth, json=data).status_code == 422
    assert client.get(url, headers=auth).json()["revision"] == 0


def test_concurrent_save_and_changed_orders_reject_stale_draft(client, headers):
    auth = headers()
    order, url = create(client, auth)
    data = split(client.get(url, headers=auth).json())
    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(lambda _: client.put(url, headers=auth, json=data).status_code, range(2)))
    assert sorted(results) == [200, 409]
    data = split(client.get(url, headers=auth).json())
    assert (
        client.patch(BASE + "/orders/" + order["id"], headers=auth, json={"status": "preparing"}).status_code
        == 200
    )
    assert client.put(url, headers=auth, json=data).status_code == 409
    assert client.get(url, headers=auth).json()["revision"] == 1


def test_new_and_cancelled_orders_project_into_existing_accounts(client, headers):
    auth = headers()
    first, url = create(client, auth)
    client.put(url, headers=auth, json=split(client.get(url, headers=auth).json()))
    second, _ = create(client, auth, 1)
    current = client.get(url, headers=auth).json()
    assert current["totalCents"] == 36000
    assert current["accounts"][0]["totalCents"] == 24000
    assert (
        client.patch(
            BASE + "/orders/" + first["id"],
            headers=auth,
            json={"status": "cancelled", "reason": "Prueba de cancelación"},
        ).status_code
        == 200
    )
    current = client.get(url, headers=auth).json()
    assert current["totalCents"] == second["totalCents"]
    assert sum(account["totalCents"] for account in current["accounts"]) == second["totalCents"]


def test_transfer_keeps_snapshots_visits_and_history_without_closing_source(client, headers):
    auth = headers()
    order, source_url = create(client, auth)
    source = client.get(source_url, headers=auth).json()
    client.put(source_url, headers=auth, json=split(source))
    response = client.post(
        BASE + "/orders/" + order["id"] + "/transfer",
        headers=auth,
        json={
            "destinationTableId": "t2",
            "expectedRevision": 1,
            "reason": "El grupo cambia de mesa",
        },
    )
    assert response.status_code == 200, response.text
    moved = response.json()
    assert moved["id"] == order["id"] and moved["items"] == order["items"]
    assert moved["totalCents"] == order["totalCents"] and moved["status"] == order["status"]
    assert moved["tableId"] == "t2" and moved["visitId"] != order["visitId"] and moved["revision"] == 2
    assert client.get(source_url, headers=auth).json()["totalCents"] == 0
    destination = client.get(BASE + "/floor-visits/" + moved["visitId"] + "/accounts", headers=auth).json()
    assert destination["totalCents"] == order["totalCents"]
    assert destination["events"][0]["reason"] == "El grupo cambia de mesa"
    details = destination["events"][0]["details"]
    assert details["fromVisitId"] == order["visitId"] and details["toVisitId"] == moved["visitId"]
    assert details["items"] == order["items"] and details["totalCents"] == order["totalCents"]
    with client.app.state.database.sessions() as db:
        assert db.scalar(select(TableVisit).where(TableVisit.id == order["visitId"])).closed_at is None
    history = client.get(BASE + "/orders/" + order["id"] + "/history", headers=auth).json()
    assert "Traslado" in history["events"][-1]["reason"]
    assert len(client.get(BASE + "/orders", headers=auth).json()) == 1


def test_accounts_and_transfer_permissions_isolation_stale_and_paid(client, headers):
    auth = headers()
    order, url = create(client, auth)
    transfer = BASE + "/orders/" + order["id"] + "/transfer"
    data = {"destinationTableId": "t2", "expectedRevision": 1, "reason": "Cambio"}
    assert client.post(transfer, headers=headers("mesero@demo.local"), json=data).status_code == 403
    assert client.get(url, headers=headers("cocina@demo.local")).status_code == 403
    assert client.get(url.replace("/demo/", "/other/"), headers=auth).status_code == 403
    assert client.post(transfer, headers=auth, json={**data, "expectedRevision": 0}).status_code == 409
    assert client.post(transfer, headers=auth, json={**data, "destinationTableId": "t1"}).status_code == 400
    assert (
        client.post(transfer, headers=auth, json={**data, "destinationTableId": "missing"}).status_code == 404
    )
    assert client.post(transfer, headers=auth, json={**data, "reason": " "}).status_code == 422
    for status in ("preparing", "ready", "served"):
        assert (
            client.patch(BASE + "/orders/" + order["id"], headers=auth, json={"status": status}).status_code
            == 200
        )
    assert client.post(BASE + "/tables/t1/checkout", headers=auth).status_code == 200
    assert client.get(url, headers=auth).json()["closed"] is True
    assert client.post(transfer, headers=auth, json={**data, "expectedRevision": 5}).status_code == 409
    current = client.get(url, headers=auth).json()
    assert client.put(url, headers=auth, json=split(current)).status_code == 409


def test_transfer_rejects_blocked_destination_without_creating_visit(client, headers):
    auth = headers()
    order, _ = create(client, auth)
    with client.app.state.database.sessions.begin() as db:
        # Seed IDs are obtained from the authenticated account, not assumed.
        actor = client.get("/api/auth/me", headers=auth).json()["id"]
        db.add(
            TableControl(
                table_id="t2",
                restaurant_id="demo",
                availability="blocked",
                reason="Mantenimiento",
                updated_by=actor,
            )
        )
    response = client.post(
        BASE + "/orders/" + order["id"] + "/transfer",
        headers=auth,
        json={
            "destinationTableId": "t2",
            "expectedRevision": 1,
            "reason": "Mover grupo",
        },
    )
    assert response.status_code == 409
    assert client.get(BASE + "/orders", headers=auth).json() == [order]
    with client.app.state.database.sessions() as db:
        assert db.scalar(select(TableVisit).where(TableVisit.table_id == "t2")) is None


def test_accounts_contract_matches_inputs_and_actual_output(client, headers):
    doc = json.loads((REPOSITORY_ROOT / "docs/contracts/beta-openapi.yaml").read_text(encoding="utf-8"))
    for model in (AccountsInput, TransferInput):
        actual = model.model_json_schema(by_alias=True, ref_template="#/components/schemas/Ordering{model}")
        for name, definition in actual.pop("$defs", {}).items():
            assert doc["components"]["schemas"]["Ordering" + name] == definition
        assert doc["components"]["schemas"]["Ordering" + model.__name__] == actual
    auth = headers()
    _, url = create(client, auth)
    view = client.get(url, headers=auth).json()
    assert set(view) == set(doc["components"]["schemas"]["OrderingAccountView"]["properties"])
    runtime = client.get("/openapi.json").json()
    assert "/api/restaurants/{rid}/floor-visits/{vid}/accounts" in runtime["paths"]
    assert "/api/restaurants/{rid}/orders/{oid}/transfer" in runtime["paths"]
