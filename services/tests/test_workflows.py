from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

BASE = "/api/restaurants/demo"


def booking(**changes):
    return {
        "date": (datetime.now(UTC) + timedelta(days=1)).date().isoformat(),
        "time": "14:00",
        "guests": 2,
        "name": "Ana Beta",
        "email": "ana@demo.local",
        "consent": True,
        "tableId": "t1",
        **changes,
    }


def test_health_and_openapi(client):
    assert client.get("/health").json()["backend"] == "python-fastapi"
    schema = client.get("/openapi.json").json()
    assert "/api/auth/login" in schema["paths"]
    assert "/public/restaurants/{slug}/reservations" in schema["paths"]
    assert client.get(BASE + "/tables").status_code == 401


def test_order_kitchen_checkout_and_prices(client, headers):
    manager, waiter, kitchen = headers(), headers("mesero@demo.local"), headers("cocina@demo.local")
    response = client.post(
        BASE + "/orders",
        headers=waiter,
        json={
            "tableId": "t1",
            "items": [
                {"productId": "p1", "quantity": 2, "priceCents": 1},
                {"productId": "p3", "quantity": 1},
            ],
        },
    )
    assert response.status_code == 201, response.text
    order = response.json()
    assert order["totalCents"] == 27500
    assert client.post(BASE + "/tables/t1/checkout", headers=waiter).status_code == 409
    assert (
        client.patch(
            BASE + "/orders/" + order["id"], headers=waiter, json={"status": "preparing"}
        ).status_code
        == 403
    )
    for status in ["preparing", "ready"]:
        assert (
            client.patch(
                BASE + "/orders/" + order["id"], headers=kitchen, json={"status": status}
            ).status_code
            == 200
        )
    assert (
        client.patch(BASE + "/orders/" + order["id"], headers=waiter, json={"status": "served"}).status_code
        == 200
    )
    result = client.post(BASE + "/tables/t1/checkout", headers=manager)
    assert result.json()["table"]["status"] == "free"
    assert client.get(BASE + "/reports", headers=manager).json()["revenueCents"] == 27500


def test_reservation_conflict_mail_and_cancel(client, headers):
    manager = headers()
    first = client.post("/public/restaurants/casa-demo/reservations", json=booking())
    assert first.status_code == 201, first.text
    row = first.json()
    assert client.post("/public/restaurants/casa-demo/reservations", json=booking()).status_code == 409
    assert client.get("/public/reservations/" + row["id"], params={"token": "invalid"}).status_code == 404
    response = client.get("/public/reservations/" + row["id"], params={"token": row["token"]})
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert client.get(BASE + "/mail", headers=manager).json()[0]["recipient"] == "ana@demo.local"
    assert (
        client.post("/public/reservations/" + row["id"] + "/cancel", json={"token": row["token"]}).json()[
            "status"
        ]
        == "cancelled"
    )
    assert client.post("/public/restaurants/casa-demo/reservations", json=booking()).status_code == 201


def test_concurrent_reservations_only_allocate_once(client):
    def create(_):
        return client.post("/public/restaurants/casa-demo/reservations", json=booking()).status_code

    with ThreadPoolExecutor(max_workers=2) as executor:
        assert sorted(executor.map(create, range(2))) == [201, 409]


def test_customer_isolation_and_scope(client, headers):
    customer = headers("cliente@demo.local")
    response = client.post(
        "/public/restaurants/casa-demo/reservations",
        headers=customer,
        json=booking(email="cliente@demo.local"),
    )
    assert response.status_code == 201
    row = response.json()
    assert client.get("/api/customer/reservations", headers=customer).json()[0]["id"] == row["id"]
    assert client.get(BASE + "/tables", headers=customer).status_code == 403
    assert client.get("/api/restaurants/other/tables", headers=headers()).status_code == 403
    other = client.post(
        "/api/auth/register", json={"name": "Otro", "email": "otro@demo.local", "password": "testpass123"}
    ).json()
    assert (
        client.post(
            "/api/customer/reservations/" + row["id"] + "/cancel",
            headers={"Authorization": "Bearer " + other["accessToken"]},
        ).status_code
        == 404
    )


def test_page_draft_publish_history_and_validation(client, headers):
    manager = headers()
    assert client.get("/public/restaurants").json() == []
    upcoming = client.get("/public/restaurants", params={"include_unpublished": True}).json()
    assert [(r["slug"], r["published"]) for r in upcoming] == [("casa-demo", False)]
    assert upcoming[0]["occupancy"] is None or 0 <= upcoming[0]["occupancy"] <= 100
    invalid = {"projectData": {}, "html": "<script>alert(1)</script>", "css": ""}
    assert client.put(BASE + "/page", headers=manager, json=invalid).status_code == 400
    valid = {
        "projectData": {"pages": [{"component": "<h1>Casa nueva</h1>"}]},
        "html": "<h1>Casa nueva</h1>",
        "css": "h1{color:green}",
    }
    assert client.put(BASE + "/page", headers=manager, json=valid).status_code == 200
    assert client.post(BASE + "/page/publish", headers=manager).status_code == 200
    assert len(client.get("/public/restaurants").json()) == 1
    assert client.get("/public/restaurants").json()[0]["published"] is True
    assert "Casa nueva" in client.get("/public/restaurants/casa-demo/page").json()["html"]
    history = client.get(BASE + "/page/history", headers=manager).json()
    assert (
        client.post(BASE + "/page/history/" + history[0]["id"] + "/restore", headers=manager).status_code
        == 200
    )


def test_vision_zone_and_deduplicated_alert(client, headers):
    manager = headers()
    assert len(client.get(BASE + "/vision/frames", headers=manager).json()) == 25
    assert client.get(BASE + "/vision/frames/0", headers=manager).headers["content-type"] == "image/jpeg"
    assert (
        client.post(
            BASE + "/zones",
            headers=manager,
            json={"tableId": "t1", "points": [[0.1, 0.1], [0.8, 0.1], [0.8, 0.7]]},
        ).status_code
        == 200
    )
    assert (
        client.post(
            BASE + "/zones", headers=manager, json={"tableId": "t1", "points": [[0, 0], [0, 0], [1, 1]]}
        ).status_code
        == 400
    )
    for action in ["arrive", "wait", "wait"]:
        result = client.post(
            BASE + "/vision/observe", headers=manager, json={"tableId": "t1", "action": action}
        )
        assert result.status_code == 200, result.text
    events = client.get(BASE + "/vision-events", headers=manager).json()
    assert len([e for e in events if e["eventType"] == "table_unattended"]) == 1
    assert result.json()["result"]["unattended"] is True
    assert (
        client.post(
            BASE + "/vision/observe", headers=manager, json={"tableId": "t1", "action": "attend"}
        ).json()["table"]["status"]
        == "occupied"
    )


def test_logout_revokes_session_and_roles(client, headers):
    kitchen = headers("cocina@demo.local")
    assert client.get(BASE + "/users", headers=kitchen).status_code == 403
    assert client.get(BASE + "/reports", headers=kitchen).status_code == 403
    assert client.post("/api/auth/logout", headers=kitchen).status_code == 200
    assert client.get(BASE + "/tables", headers=kitchen).status_code == 401


def test_websocket_authorized_and_notifies_committed_changes(client, headers):
    manager = headers()
    token = manager["Authorization"].removeprefix("Bearer ")
    with client.websocket_connect("/ws", headers={"Origin": "http://127.0.0.1:5174"}) as socket:
        socket.send_json({"token": token, "restaurantId": "demo"})
        assert socket.receive_json()["type"] == "connected"
        response = client.post(
            BASE + "/tables", headers=manager, json={"label": "Mesa websocket", "seats": 2}
        )
        assert response.status_code == 201
        event = socket.receive_json()
        assert event["restaurantId"] == "demo"
        assert event["entity"] == "tables"
