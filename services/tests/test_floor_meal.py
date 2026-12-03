BASE = "/api/restaurants/demo"


def state(client, auth, tid="t1"):
    return next(t for t in client.get(BASE + "/floor-state", headers=auth).json()["tables"] if t["id"] == tid)


def delivered_order(client, auth, tid="t1"):
    response = client.post(
        BASE + "/orders", headers=auth, json={"tableId": tid, "items": [{"productId": "p1", "quantity": 1}]}
    )
    assert response.status_code == 201
    oid = response.json()["id"]
    for status in ["preparing", "ready", "served"]:
        assert client.patch(BASE + "/orders/" + oid, headers=auth, json={"status": status}).status_code == 200
    return oid


def test_meal_is_manual_revisioned_and_scoped_to_active_visit(client, headers):
    auth = headers()
    client.post(BASE + "/tables/t1/occupy", headers=auth)
    visit = state(client, auth)["activeVisit"]
    path = BASE + "/floor-visits/" + visit["id"] + "/meal"
    assert visit["meal"] is None
    assert (
        client.patch(path, headers=auth, json={"expectedRevision": 0, "phase": "dining"}).status_code == 409
    )
    delivered_order(client, auth)
    assert state(client, auth)["activeVisit"]["meal"] is None  # delivery never infers eating
    assert (
        client.patch(path, headers=auth, json={"expectedRevision": 0, "phase": "dining"}).status_code == 200
    )
    meal = state(client, auth)["activeVisit"]["meal"]
    assert meal["phase"] == "dining" and meal["revision"] == 1 and meal["updatedAt"]
    assert (
        client.patch(path, headers=auth, json={"expectedRevision": 0, "phase": "finishing"}).status_code
        == 409
    )
    assert state(client, auth)["activeVisit"]["meal"] == meal
    assert (
        client.patch(path, headers=auth, json={"expectedRevision": 1, "phase": "finishing"}).status_code
        == 200
    )
    assert state(client, auth)["activeVisit"]["meal"]["phase"] == "finishing"
    assert client.post(BASE + "/tables/t1/checkout", headers=auth).status_code == 200
    assert (
        client.patch(path, headers=auth, json={"expectedRevision": 2, "phase": "unknown"}).status_code == 409
    )
    client.post(BASE + "/tables/t1/occupy", headers=auth)
    assert state(client, auth)["activeVisit"]["meal"] is None


def test_meal_permissions_validation_and_clear(client, headers):
    auth = headers()
    delivered_order(client, auth)
    path = BASE + "/floor-visits/" + state(client, auth)["activeVisit"]["id"] + "/meal"
    data = {"expectedRevision": 0, "phase": "finishing"}
    assert client.patch(path, headers=headers("cocina@demo.local"), json=data).status_code == 403
    assert client.patch(path.replace("/demo/", "/other/"), headers=auth, json=data).status_code == 403
    assert client.patch(path, headers=auth, json={**data, "phase": "detected"}).status_code == 422
    assert client.patch(path, headers=headers("mesero@demo.local"), json=data).status_code == 200
    assert (
        client.patch(path, headers=auth, json={"expectedRevision": 1, "phase": "unknown"}).status_code == 200
    )
    assert state(client, auth)["activeVisit"]["meal"]["phase"] == "unknown"


def test_service_orders_are_real_transitions_and_exclude_closed(client, headers):
    auth = headers()
    oid = delivered_order(client, auth)
    order = state(client, auth)["serviceOrders"][0]
    assert order["id"] == oid and order["status"] == "served"
    assert order["item"] and order["updatedAt"] and order["createdAt"]
    assert state(client, auth, "t2")["serviceOrders"] == []
    assert client.post(BASE + "/tables/t1/checkout", headers=auth).status_code == 200
    assert state(client, auth)["serviceOrders"] == []
