from datetime import timedelta

from restaurant_backend.core.security import utcnow


def test_controls_enforce_availability_revision_and_waiter_scope(client, headers):
    auth = headers()
    path = "/api/restaurants/demo/floor-tables/t1/control"
    block = {"expectedRevision": 0, "availability": "blocked", "reason": "Mantenimiento"}
    assert client.patch(path, headers=auth, json=block).status_code == 200
    assert client.post("/api/restaurants/demo/tables/t1/occupy", headers=auth).status_code == 409
    assert (
        client.post(
            "/api/restaurants/demo/orders",
            headers=auth,
            json={"tableId": "t1", "items": [{"productId": "p1", "quantity": 1}]},
        ).status_code
        == 409
    )
    date = (utcnow() + timedelta(days=2)).date().isoformat()
    slots = client.get(
        "/public/restaurants/casa-demo/availability", params={"date": date, "time": "14:00", "guests": 1}
    )
    assert slots.status_code == 200
    assert "t1" not in [row["id"] for row in slots.json()]
    assert (
        client.patch(
            path, headers=auth, json={"expectedRevision": 1, "assignedWaiterId": "u-kitchen"}
        ).status_code
        == 422
    )
    assert (
        client.patch(
            path, headers=auth, json={"expectedRevision": 1, "assignedWaiterId": "u-waiter"}
        ).status_code
        == 200
    )
    assert (
        client.patch(path, headers=auth, json={"expectedRevision": 1, "availability": "ready"}).status_code
        == 409
    )
    state = client.get("/api/restaurants/demo/floor-state", headers=auth).json()
    table = next(row for row in state["tables"] if row["id"] == "t1")
    assert table["availability"] == "blocked" and table["reason"] == "Mantenimiento"
    assert table["assignedWaiterName"] == "Mesero Demo" and table["status"] == "free"
    waiter = headers("mesero@demo.local")
    assert (
        client.patch(path, headers=waiter, json={"expectedRevision": 2, "assignedWaiterId": None}).status_code
        == 403
    )
    assert (
        client.patch(path, headers=waiter, json={"expectedRevision": 2, "availability": "ready"}).status_code
        == 200
    )
    assert client.post("/api/restaurants/demo/tables/t1/occupy", headers=waiter).status_code == 200
    assert (
        client.patch(
            path, headers=auth, json={"expectedRevision": 3, "availability": "cleaning", "reason": "Limpieza"}
        ).status_code
        == 409
    )


def test_control_motives_and_roles(client, headers):
    path = "/api/restaurants/demo/floor-tables/t6/control"
    data = {"expectedRevision": 0, "availability": "cleaning", "reason": ""}
    assert client.patch(path, headers=headers(), json=data).status_code == 422
    data["reason"] = "Cambio de turno"
    assert client.patch(path, headers=headers("cocina@demo.local"), json=data).status_code == 403
    assert client.patch(path.replace("/demo/", "/other/"), headers=headers(), json=data).status_code == 403
    assert client.patch(path, headers=headers("mesero@demo.local"), json=data).status_code == 200
