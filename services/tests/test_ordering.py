import json
from concurrent.futures import ThreadPoolExecutor

from sqlalchemy import func, inspect, select

from restaurant_backend.core.config import REPOSITORY_ROOT
from restaurant_backend.database.models import Order

BASE = "/api/restaurants/demo"


def test_beta_contract_documents_ordering_inputs(client):
    document = json.loads((REPOSITORY_ROOT / "docs/contracts/beta-openapi.yaml").read_text(encoding="utf-8"))
    line = document["components"]["schemas"]["Order"]["properties"]["items"]["items"]["properties"]
    assert {"choices", "notes", "optionsRevision", "expectedUnitCents"}.issubset(line)
    assert line["notes"]["maxLength"] == 500
    assert "/api/restaurants/{restaurantId}/ordering-menu" in document["paths"]
    schema = client.get("/openapi.json").json()
    assert "/api/restaurants/{rid}/products/{pid}/options" in schema["paths"]
    assert document["components"]["schemas"]["OrderingOptionsInput"]["properties"]["groups"]["maxItems"] == 8


def config(revision=0):
    return {
        "expectedRevision": revision,
        "groups": [
            {
                "id": "size",
                "name": "Tamaño",
                "kind": "variant",
                "minSelections": 1,
                "maxSelections": 1,
                "choices": [
                    {"id": "normal", "name": "Normal", "priceDeltaCents": 0},
                    {"id": "large", "name": "Grande", "priceDeltaCents": 2500},
                ],
            },
            {
                "id": "extras",
                "name": "Extras",
                "kind": "extra",
                "minSelections": 0,
                "maxSelections": 2,
                "choices": [
                    {"id": "cheese", "name": "Queso", "priceDeltaCents": 1000},
                    {"id": "avocado", "name": "Aguacate", "priceDeltaCents": 1500},
                ],
            },
        ],
    }


def order(**changes):
    return {
        "tableId": "t1",
        "items": [
            {
                "productId": "p1",
                "quantity": 2,
                "choices": ["large", "cheese"],
                "optionsRevision": 1,
                "expectedUnitCents": 15500,
                "notes": "Sin cebolla",
                **changes,
            }
        ],
    }


def test_options_prices_and_line_snapshots_survive_catalog_changes(client, headers):
    auth = headers()
    assert client.put(BASE + "/products/p1/options", headers=auth, json=config()).status_code == 200
    menu = client.get(BASE + "/ordering-menu", headers=auth).json()
    assert next(row for row in menu if row["id"] == "p1")["options"]["revision"] == 1
    response = client.post(BASE + "/orders", headers=auth, json=order(priceCents=1))
    assert response.status_code == 201, response.text
    created = response.json()
    assert created["totalCents"] == 31000
    line = created["items"][0]
    assert line["priceCents"] == 15500 and line["notes"] == "Sin cebolla"
    assert [choice["name"] for choice in line["choices"]] == ["Grande", "Queso"]
    changed = config(1)
    changed["groups"][0]["choices"][1]["name"] = "Extra grande"
    changed["groups"][0]["choices"][1]["priceDeltaCents"] = 9000
    assert client.put(BASE + "/products/p1/options", headers=auth, json=changed).status_code == 200
    saved = client.get(BASE + "/orders", headers=auth).json()[0]
    assert saved["items"] == created["items"]
    assert saved["totalCents"] == 31000
    assert "Grande" in saved["item"]


def test_required_duplicate_unknown_inactive_choices_and_stale_prices(client, headers):
    auth = headers()
    client.put(BASE + "/products/p1/options", headers=auth, json=config())
    cases = [
        ({"choices": []}, 400),
        ({"choices": ["normal", "large"]}, 400),
        ({"choices": ["large", "large"]}, 400),
        ({"choices": ["elsewhere"]}, 409),
        ({"expectedUnitCents": 1}, 409),
        ({"optionsRevision": 0}, 409),
        ({"quantity": True}, 422),
        ({"quantity": 1.5}, 422),
    ]
    for changes, status in cases:
        response = client.post(BASE + "/orders", headers=auth, json=order(**changes))
        assert response.status_code == status, response.text
    with client.app.state.database.sessions() as db:
        assert db.scalar(select(func.count(Order.id))) == 0
    changed = config(1)
    changed["groups"][0]["choices"][1]["active"] = False
    client.put(BASE + "/products/p1/options", headers=auth, json=changed)
    assert client.post(BASE + "/orders", headers=auth, json=order(optionsRevision=2)).status_code == 409


def test_unavailable_product_and_required_variants_are_not_silently_substituted(client, headers):
    auth = headers()
    document = config()
    for choice in document["groups"][0]["choices"]:
        choice["active"] = False
    client.put(BASE + "/products/p1/options", headers=auth, json=document)
    menu = client.get(BASE + "/ordering-menu", headers=auth).json()
    assert next(row for row in menu if row["id"] == "p1")["orderable"] is False
    assert client.post(BASE + "/orders", headers=auth, json=order()).status_code == 409
    client.delete(BASE + "/products/p1", headers=auth)
    assert all(row["id"] != "p1" for row in client.get(BASE + "/ordering-menu", headers=auth).json())
    assert client.post(BASE + "/orders", headers=auth, json=order()).status_code == 409


def test_options_authorization_isolation_and_schema_validation(client, headers):
    manager, waiter, kitchen = headers(), headers("mesero@demo.local"), headers("cocina@demo.local")
    url = BASE + "/products/p1/options"
    assert client.get(BASE + "/ordering-menu", headers=waiter).status_code == 200
    assert client.get(BASE + "/ordering-menu", headers=kitchen).status_code == 403
    assert client.put(url, headers=waiter, json=config()).status_code == 403
    assert client.put(url.replace("demo", "other"), headers=manager, json=config()).status_code == 403
    assert client.put(url.replace("p1", "missing"), headers=manager, json=config()).status_code == 404
    document = config()
    document["groups"][1]["choices"][0]["id"] = "normal"
    assert client.put(url, headers=manager, json=document).status_code == 422
    document = config()
    document["groups"][0]["maxSelections"] = 2
    assert client.put(url, headers=manager, json=document).status_code == 422
    document = config()
    document["groups"][0]["choices"][0]["priceDeltaCents"] = -1
    assert client.put(url, headers=manager, json=document).status_code == 422


def test_options_concurrency_and_additive_schema(client, headers):
    auth = headers()

    def save(_):
        return client.put(BASE + "/products/p1/options", headers=auth, json=config()).status_code

    with ThreadPoolExecutor(max_workers=2) as executor:
        assert sorted(executor.map(save, range(2))) == [200, 409]
    assert {"ordering_product_options", "ordering_line_details"}.issubset(
        inspect(client.app.state.database.engine).get_table_names()
    )


def test_same_product_can_have_separate_preparations(client, headers):
    auth = headers()
    client.put(BASE + "/products/p1/options", headers=auth, json=config())
    data = order()
    data["items"].append(
        {
            "productId": "p1",
            "quantity": 1,
            "choices": ["normal"],
            "optionsRevision": 1,
            "expectedUnitCents": 12000,
            "notes": "Otra preparación",
        }
    )
    response = client.post(BASE + "/orders", headers=auth, json=data)
    assert response.status_code == 201, response.text
    assert response.json()["totalCents"] == 43000
    assert len(response.json()["items"]) == 2
