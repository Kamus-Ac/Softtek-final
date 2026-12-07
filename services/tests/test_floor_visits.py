def table(client, auth, tid="t1"):
    return next(
        row
        for row in client.get("/api/restaurants/demo/floor-state", headers=auth).json()["tables"]
        if row["id"] == tid
    )


def test_visit_dates_and_unknown_zero_counts_survive_requests(client, headers):
    auth = headers()
    legacy = table(client, auth, "t2")
    assert legacy["status"] == "occupied" and legacy["occupiedAt"] is None
    assert legacy["activeVisit"] is None
    assert client.post("/api/restaurants/demo/tables/t1/occupy", headers=auth).status_code == 200
    first = table(client, auth)
    visit = first["activeVisit"]
    assert visit["guestCount"] is None and visit["guestSource"] is None
    path = "/api/restaurants/demo/floor-visits/" + visit["id"]
    assert client.patch(path, headers=auth, json={"guestCount": 0}).status_code == 200
    assert table(client, auth)["activeVisit"]["guestCount"] == 0
    assert client.patch(path, headers=auth, json={"guestCount": 2}).status_code == 200
    persisted = table(client, auth)
    assert persisted["activeVisit"]["guestSource"] == "manual"
    assert persisted["activeVisit"]["openedAt"] == visit["openedAt"]
    assert persisted["occupiedAt"] == first["occupiedAt"]
    assert client.patch(path, headers=auth, json={"guestCount": 3}).status_code == 422
    assert client.patch(path, headers=auth, json={"guestCount": None}).status_code == 200
    assert table(client, auth)["activeVisit"]["guestCount"] is None
    assert client.post("/api/restaurants/demo/tables/t1/checkout", headers=auth).status_code == 200
    assert table(client, auth)["activeVisit"] is None
    assert client.patch(path, headers=auth, json={"guestCount": 1}).status_code == 409


def test_visit_roles_and_isolation(client, headers):
    auth = headers()
    client.post("/api/restaurants/demo/tables/t1/occupy", headers=auth)
    visit = table(client, auth)["activeVisit"]["id"]
    path = "/api/restaurants/demo/floor-visits/" + visit
    assert client.patch(path, headers=headers("cocina@demo.local"), json={"guestCount": 1}).status_code == 403
    assert (
        client.patch(
            "/api/restaurants/other/floor-visits/" + visit, headers=auth, json={"guestCount": 1}
        ).status_code
        == 403
    )
    assert client.patch(path, headers=headers("mesero@demo.local"), json={"guestCount": 1}).status_code == 200


def test_floor_order_count_excludes_cancelled_and_paid(client, headers):
    auth = headers()
    base = "/api/restaurants/demo"
    assert table(client, auth)["activeOrders"] == 0
    for final_status in ["cancelled", "paid"]:
        response = client.post(
            base + "/orders",
            headers=auth,
            json={"tableId": "t1", "items": [{"productId": "p1", "quantity": 2}]},
        )
        assert response.status_code == 201
        oid = response.json()["id"]
        assert table(client, auth)["activeOrders"] == 1
        assert table(client, auth, "t2")["activeOrders"] == 0
        transitions = ["cancelled"] if final_status == "cancelled" else ["preparing", "ready", "served"]
        for status in transitions:
            assert (
                client.patch(
                    base + "/orders/" + oid,
                    headers=auth,
                    json={"status": status, "reason": "Prueba de transición"},
                ).status_code
                == 200
            )
        if final_status == "paid":
            assert table(client, auth)["activeOrders"] == 1
            assert client.post(base + "/tables/t1/checkout", headers=auth).status_code == 200
        assert table(client, auth)["activeOrders"] == 0
