BASE = "/api/restaurants/demo"


def stock(client, auth, quantity, tracked=True, threshold=2):
    response = client.put(
        BASE + "/inventory/p1",
        headers=auth,
        json={"tracked": tracked, "quantity": quantity, "lowThreshold": threshold},
    )
    assert response.status_code == 200, response.text
    return response.json()


def order(client, auth, quantity, table="t1"):
    return client.post(
        BASE + "/orders",
        headers=auth,
        json={"tableId": table, "items": [{"productId": "p1", "quantity": quantity}]},
    )


def catalog_menu(client):
    from restaurant_backend.services import catalog

    with client.app.state.database.sessions() as db:
        return catalog.profile_view(db, "demo")["menu"]


def test_stock_is_consumed_restored_and_sold_out_hides_product(client, headers):
    auth = headers()
    listed = client.get(BASE + "/inventory", headers=auth).json()
    assert {row["status"] for row in listed} == {"untracked"}
    assert stock(client, auth, 3)["status"] == "ok"

    first = order(client, auth, 2)
    assert first.status_code == 201, first.text
    row = next(r for r in client.get(BASE + "/inventory", headers=auth).json() if r["productId"] == "p1")
    assert row["quantity"] == 1 and row["status"] == "low"

    refused = order(client, auth, 2, "t2")
    assert refused.status_code == 409 and "existencias" in refused.json()["error"]

    cancelled = client.patch(
        BASE + "/orders/" + first.json()["id"],
        headers=auth,
        json={"status": "cancelled", "reason": "Cliente cambió de idea"},
    )
    assert cancelled.status_code == 200, cancelled.text
    assert stock_quantity(client, auth) == 3

    assert order(client, auth, 3, "t2").status_code == 201
    assert stock_quantity(client, auth) == 0
    assert "p1" not in {p["id"] for p in client.get(BASE + "/ordering-menu", headers=auth).json()}
    assert "p1" not in {p["id"] for p in catalog_menu(client)}
    assert order(client, auth, 1, "t3").status_code in {400, 409}

    stock(client, auth, 0, tracked=False)
    assert "p1" in {p["id"] for p in client.get(BASE + "/ordering-menu", headers=auth).json()}


def stock_quantity(client, auth):
    return next(r for r in client.get(BASE + "/inventory", headers=auth).json() if r["productId"] == "p1")[
        "quantity"
    ]


def test_only_managers_edit_stock_and_values_are_validated(client, headers):
    waiter = headers("mesero@demo.local")
    assert client.get(BASE + "/inventory", headers=waiter).status_code == 200
    assert client.put(BASE + "/inventory/p1", headers=waiter, json={"quantity": 5}).status_code == 403
    auth = headers()
    assert client.put(BASE + "/inventory/p1", headers=auth, json={"quantity": -1}).status_code == 422
    assert client.put(BASE + "/inventory/nope", headers=auth, json={"quantity": 1}).status_code == 404
