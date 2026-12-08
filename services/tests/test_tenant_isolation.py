"""Aislamiento entre restaurantes: ninguna cuenta del restaurante demo opera sobre otro restaurante."""

import re

import pytest

BASE = "/api/restaurants/demo"


@pytest.fixture
def other(client, headers):
    platform = headers("plataforma@demo.local")
    profile = {"name": "Vecino", "slug": "vecino-local", "city": "Puebla"}
    response = client.post("/api/restaurants", headers=platform, json=profile)
    assert response.status_code == 201, response.text
    rid = response.json()["id"]
    table = client.post(
        f"/api/restaurants/{rid}/tables", headers=platform, json={"label": "Mesa ajena", "seats": 2}
    )
    product = client.post(
        f"/api/restaurants/{rid}/products",
        headers=platform,
        json={"name": "Plato ajeno", "category": "Platos", "priceCents": 1000},
    )
    assert table.status_code == 201, table.text
    assert product.status_code == 201, product.text
    return {"rid": rid, "table": table.json()["id"], "product": product.json()["id"]}


@pytest.mark.parametrize(
    "account", ["admin@demo.local", "mesero@demo.local", "cocina@demo.local", "cliente@demo.local", None]
)
def test_no_route_of_another_restaurant_succeeds(client, headers, other, account):
    auth = headers(account) if account else {}
    paths = client.app.openapi()["paths"]
    checked = 0
    for path, operations in paths.items():
        if "{rid}" not in path:
            continue
        url = re.sub(r"\{[^}]+\}", "x", path.replace("{rid}", other["rid"]))
        for method in operations:
            response = client.request(method.upper(), url, headers=auth, json={})
            assert response.status_code >= 400, (account, method, path, response.status_code)
            checked += 1
    assert checked >= 80


def test_restaurant_list_and_session_only_show_own_restaurant(client, headers, other):
    for account in ["admin@demo.local", "mesero@demo.local", "cocina@demo.local"]:
        auth = headers(account)
        listed = client.get("/api/restaurants", headers=auth)
        assert listed.status_code == 200
        assert {row["id"] for row in listed.json()} <= {"demo"}
        assert client.get("/api/auth/me", headers=auth).json()["restaurantId"] == "demo"


def test_objects_of_another_restaurant_are_not_reachable_through_own_restaurant(client, headers, other):
    manager = headers()
    table = BASE + "/tables/" + other["table"]
    assert client.patch(table, headers=manager, json={"label": "Robada", "seats": 3}).status_code == 404
    assert client.delete(table, headers=manager).status_code == 404
    product = BASE + "/products/" + other["product"]
    assert client.patch(product, headers=manager, json={"name": "Robado", "priceCents": 1}).status_code == 404
    assert client.delete(product, headers=manager).status_code == 404
