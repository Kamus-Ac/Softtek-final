import json
from concurrent.futures import ThreadPoolExecutor

from test_order_contract import normalized

from restaurant_backend.core.config import REPOSITORY_ROOT
from restaurant_backend.modules.kitchen.schemas import KitchenSnapshot, ProfileInput, ProfileResponse

BASE = "/api/restaurants/demo"


def declaration(revision=0):
    return {
        "expectedRevision": revision,
        "allergens": [" Leche ", "Trigo"],
        "stationLabel": " Caliente ",
        "estimatedMinutes": 12,
    }


def create(client, auth):
    response = client.post(
        BASE + "/orders",
        headers=auth,
        json={
            "tableId": "t1",
            "notes": "Mesa con indicaciones",
            "items": [{"productId": "p1", "quantity": 2, "notes": "Sin cebolla"}],
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_declarations_are_unknown_until_reviewed_and_snapshots_do_not_follow_catalog(client, headers):
    auth = headers()
    empty = client.get(BASE + "/products/p1/kitchen-profile", headers=auth).json()
    assert empty == {"revision": 0, "allergens": None, "stationLabel": None, "estimatedMinutes": None}
    old = create(client, auth)
    assert old["items"][0]["kitchen"]["allergens"] is None
    saved = client.put(BASE + "/products/p1/kitchen-profile", headers=auth, json=declaration())
    assert saved.status_code == 200, saved.text
    assert saved.json()["allergens"] == ["Leche", "Trigo"]
    order = create(client, auth)
    snapshot = order["items"][0]["kitchen"]
    assert snapshot == {
        "allergens": ["Leche", "Trigo"],
        "stationLabel": "Caliente",
        "estimatedMinutes": 12,
        "profileRevision": 1,
    }
    changed = declaration(1) | {"allergens": [], "stationLabel": "Fría", "estimatedMinutes": None}
    assert client.put(BASE + "/products/p1/kitchen-profile", headers=auth, json=changed).status_code == 200
    rows = {row["id"]: row for row in client.get(BASE + "/orders", headers=auth).json()}
    assert rows[old["id"]]["items"] == old["items"]
    assert rows[order["id"]]["items"] == order["items"]
    assert create(client, auth)["items"][0]["kitchen"]["allergens"] == []


def test_profile_roles_scope_validation_and_conflicting_sessions(client, headers):
    admin = headers()
    for address in ("cocina@demo.local", "mesero@demo.local"):
        auth = headers(address)
        assert client.get(BASE + "/products/p1/kitchen-profile", headers=auth).status_code == 200
        assert (
            client.put(BASE + "/products/p1/kitchen-profile", headers=auth, json=declaration()).status_code
            == 403
        )
    assert (
        client.put(
            BASE + "/products/no-existe/kitchen-profile", headers=admin, json=declaration()
        ).status_code
        == 404
    )
    for changes in (
        {"allergens": [""]},
        {"allergens": ["Leche", "leche"]},
        {"estimatedMinutes": 1.5},
        {"estimatedMinutes": True},
        {"allergens": ["a"] * 21},
    ):
        assert (
            client.put(
                BASE + "/products/p1/kitchen-profile", headers=admin, json=declaration() | changes
            ).status_code
            == 422
        )
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(
            pool.map(
                lambda _: client.put(
                    BASE + "/products/p1/kitchen-profile", headers=admin, json=declaration()
                ),
                range(2),
            )
        )
    assert sorted(response.status_code for response in responses) == [200, 409]
    assert client.get(BASE + "/products/p1/kitchen-profile", headers=admin).json()["revision"] == 1


def test_kitchen_profile_contract_matches_models_and_runtime(client):
    doc = json.loads((REPOSITORY_ROOT / "docs/contracts/beta-openapi.yaml").read_text(encoding="utf-8"))
    for model in (ProfileInput, ProfileResponse, KitchenSnapshot):
        name = model.__name__ if model == KitchenSnapshot else "Kitchen" + model.__name__
        assert normalized(doc["components"]["schemas"][name]) == normalized(
            model.model_json_schema(by_alias=True)
        )
    runtime = client.get("/openapi.json").json()
    assert "put" in runtime["paths"]["/api/restaurants/{rid}/products/{pid}/kitchen-profile"]
    assert "kitchen" in doc["components"]["schemas"]["OrderLineSnapshot"]["properties"]
