import json
from concurrent.futures import ThreadPoolExecutor

from test_order_contract import normalized
from test_ordering import config

from restaurant_backend.core.config import REPOSITORY_ROOT
from restaurant_backend.modules.kitchen.production_schemas import (
    ClockResponse,
    ProductionAction,
    ProductionEvent,
    ProductionLine,
    ProductionSummary,
)
from restaurant_backend.modules.ordering.models import OrderLineDetails

BASE = "/api/restaurants/demo"


def test_production_contract_matches_runtime_models():
    doc = json.loads((REPOSITORY_ROOT / "docs/contracts/beta-openapi.yaml").read_text(encoding="utf-8"))
    for model in (ClockResponse, ProductionAction, ProductionLine, ProductionSummary, ProductionEvent):
        assert normalized(doc["components"]["schemas"]["Kitchen" + model.__name__]) == normalized(
            model.model_json_schema(by_alias=True, ref_template="#/components/schemas/Kitchen{model}")
        )
    assert "production" in doc["components"]["schemas"]["OrderResponse"]["properties"]


def create(client, auth):
    assert client.put(BASE + "/products/p1/options", headers=auth, json=config()).status_code == 200
    response = client.post(
        BASE + "/orders",
        headers=auth,
        json={"tableId": "t1", "items": [{"productId": "p1", "quantity": 2, "choices": ["large", "cheese"]}]},
    )
    assert response.status_code == 201, response.text
    return response.json()


def act(client, auth, order, action, quantity=1, component="base", **extra):
    return client.post(
        BASE + "/orders/" + order["id"] + "/production/" + order["items"][0]["id"],
        headers=auth,
        json={
            "expectedRevision": order["revision"],
            "action": action,
            "quantity": quantity,
            "componentId": component,
            **extra,
        },
    )


def test_dishes_and_extras_can_be_delivered_independently_without_changing_the_sale(client, headers):
    admin, kitchen, waiter = headers(), headers("cocina@demo.local"), headers("mesero@demo.local")
    order = create(client, admin)
    snapshot = order["items"]
    assert order["totalCents"] == 31000
    assert order["production"]["soldQuantity"] == 2 and order["production"]["quantity"] == 4
    vid = order["visitId"]
    accounts = BASE + "/floor-visits/" + vid + "/accounts"
    assert (
        client.get(accounts, headers=admin).json()["ordersToken"]
        == client.get(accounts, headers=admin).json()["ordersToken"]
    )
    for action, auth in [("prepare", kitchen), ("ready", kitchen), ("serve", waiter)]:
        response = act(client, auth, order, action)
        assert response.status_code == 200, response.text
        order = response.json()
    assert order["status"] == "preparing" and order["production"]["served"] == 1
    assert order["items"] == snapshot and order["totalCents"] == 31000
    assert (
        client.patch(
            BASE + "/orders/" + order["id"],
            headers=admin,
            json={"status": "cancelled", "reason": "Cambio", "expectedRevision": order["revision"]},
        ).status_code
        == 409
    )
    assert client.post(BASE + "/tables/t1/checkout", headers=admin).status_code == 409
    moved = act(
        client,
        kitchen,
        order,
        "station",
        component="extra-cheese",
        stationLabel="Barra",
        reason="Preparación separada",
    )
    assert moved.status_code == 200, moved.text
    order = moved.json()
    assert order["production"]["lines"][1]["stationLabel"] == "Barra"
    for component, quantity in [("base", 1), ("extra-cheese", 2)]:
        for action, auth in [("prepare", kitchen), ("ready", kitchen), ("serve", waiter)]:
            response = act(client, auth, order, action, quantity, component)
            assert response.status_code == 200, response.text
            order = response.json()
    assert order["status"] == "served" and order["production"]["served"] == 4
    assert (
        order["production"]["pending"]
        == order["production"]["ready"]
        == order["production"]["preparing"]
        == 0
    )
    assert order["items"] == snapshot
    events = client.get(BASE + "/orders/" + order["id"] + "/production-history", headers=admin).json()
    assert len(events) == 10 and events[3]["action"] == "station"
    assert events[3]["quantity"] == 0
    assert all(row["actorName"] and row["orderRevision"] >= 2 for row in events)
    closed = client.post(BASE + "/tables/t1/checkout", headers=admin)
    assert closed.status_code == 200 and closed.json()["totalCents"] == 31000
    paid = next(row for row in client.get(BASE + "/orders", headers=admin).json() if row["id"] == order["id"])
    assert act(client, kitchen, paid, "prepare").status_code == 409


def test_same_revision_cannot_prepare_twice_and_permissions_remain_distinct(client, headers):
    admin, kitchen, waiter = headers(), headers("cocina@demo.local"), headers("mesero@demo.local")
    order = create(client, admin)
    assert act(client, waiter, order, "prepare").status_code == 403
    assert act(client, kitchen, order, "serve").status_code == 403
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: act(client, kitchen, order, "prepare"), range(2)))
    assert sorted(result.status_code for result in results) == [200, 409]
    current = next(
        row for row in client.get(BASE + "/orders", headers=admin).json() if row["id"] == order["id"]
    )
    assert current["production"]["preparing"] == 1 and current["revision"] == 2
    assert act(client, kitchen, current, "ready", 2).status_code == 409
    assert act(client, kitchen, current, "prepare", component="extra-no-vendido").status_code == 404
    for changes in (
        {"quantity": 0},
        {"quantity": True},
        {"quantity": 1.5},
        {"action": "station", "reason": " "},
    ):
        response = act(
            client,
            kitchen,
            current,
            changes.get("action", "prepare"),
            **{key: value for key, value in changes.items() if key != "action"},
        )
        assert response.status_code == 422, response.text
    events = client.get(BASE + "/orders/" + order["id"] + "/production-history", headers=admin).json()
    assert len(events) == 1


def test_legacy_options_are_not_reconstructed_from_the_current_catalog(client, headers):
    auth = headers()
    order = create(client, auth)
    with client.app.state.database.sessions.begin() as db:
        row = db.get(OrderLineDetails, order["items"][0]["id"])
        data = json.loads(row.document_json)
        for choice in data["choices"]:
            choice.pop("kind", None)
        row.document_json = json.dumps(data)
    current = next(
        row for row in client.get(BASE + "/orders", headers=auth).json() if row["id"] == order["id"]
    )
    assert current["production"]["hasLegacyOptions"] is True
    assert current["production"]["quantity"] == current["production"]["soldQuantity"] == 2
    assert act(client, auth, current, "prepare", component="extra-cheese").status_code == 404
    changed = client.patch(
        BASE + "/orders/" + order["id"],
        headers=auth,
        json={"status": "preparing", "expectedRevision": current["revision"]},
    )
    assert changed.status_code == 200
    assert changed.json()["production"]["preparing"] == 2


def test_whole_order_actions_record_only_units_that_remained_to_move(client, headers):
    auth = headers()
    order = create(client, auth)
    for action in ("prepare", "ready", "serve"):
        response = act(client, auth, order, action)
        assert response.status_code == 200, response.text
        order = response.json()
    response = client.patch(
        BASE + "/orders/" + order["id"],
        headers=auth,
        json={"status": "ready", "expectedRevision": order["revision"]},
    )
    assert response.status_code == 200, response.text
    assert response.json()["production"]["ready"] == 3
    events = client.get(BASE + "/orders/" + order["id"] + "/production-history", headers=auth).json()
    bulk = {entry["componentId"]: entry["quantity"] for entry in events if entry["action"] == "bulk-ready"}
    assert bulk == {"base": 1, "extra-cheese": 2}
    assert response.json()["items"] == order["items"]
