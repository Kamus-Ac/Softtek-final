from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

from sqlalchemy import event, func, select

from restaurant_backend.database.models import Order

BASE = "/api/restaurants/demo"


def test_order_list_batches_metadata_instead_of_querying_per_card(client, headers):
    auth = headers()
    for _ in range(8):
        assert client.post(BASE + "/orders", headers=auth, json=body()).status_code == 201
    queries = []

    def track(connection, cursor, statement, parameters, context, many):
        if statement.lstrip().upper().startswith("SELECT"):
            queries.append(statement)

    engine = client.app.state.database.engine
    event.listen(engine, "before_cursor_execute", track)
    try:
        response = client.get(BASE + "/orders", headers=auth)
        assert response.status_code == 200 and len(response.json()) == 8
        assert len(queries) <= 8, len(queries)
    finally:
        event.remove(engine, "before_cursor_execute", track)


def body(key=None):
    return {
        "clientRequestId": key or str(uuid4()),
        "tableId": "t1",
        "items": [{"productId": "p1", "quantity": 1}],
        "notes": "Prueba de envío",
    }


def test_duplicate_and_concurrent_submissions_create_one_order(client, headers):
    auth, data = headers(), body()

    def create(_):
        return client.post(BASE + "/orders", headers=auth, json=data)

    with ThreadPoolExecutor(max_workers=2) as executor:
        responses = list(executor.map(create, range(2)))
    assert all(response.status_code == 201 for response in responses)
    assert responses[0].json()["id"] == responses[1].json()["id"]
    assert sum(response.json().get("replayed", False) for response in responses) == 1
    oid = responses[0].json()["id"]
    with client.app.state.database.sessions() as db:
        assert db.scalar(select(func.count(Order.id))) == 1
    events = client.get(BASE + "/orders/" + oid + "/history", headers=auth).json()
    assert len(events["events"]) == 1 and events["revision"] == 1
    receipt = client.get(BASE + "/order-requests/" + data["clientRequestId"], headers=auth)
    assert receipt.status_code == 200 and receipt.json()["orderId"] == oid


def test_reused_key_with_other_content_or_actor_rejects_without_mutation(client, headers):
    auth, data = headers(), body()
    saved = client.post(BASE + "/orders", headers=auth, json=data).json()
    altered = body(data["clientRequestId"])
    altered["items"][0]["quantity"] = 2
    assert client.post(BASE + "/orders", headers=auth, json=altered).status_code == 409
    waiter = headers("mesero@demo.local")
    assert client.post(BASE + "/orders", headers=waiter, json=data).status_code == 409
    assert client.get(BASE + "/order-requests/" + data["clientRequestId"], headers=waiter).status_code == 404
    assert len(client.get(BASE + "/orders", headers=auth).json()) == 1
    assert client.get(BASE + "/orders/" + saved["id"] + "/history", headers=auth).json()["revision"] == 1


def test_revisions_reject_stale_intent_and_history_covers_checkout(client, headers):
    manager, kitchen, waiter = headers(), headers("cocina@demo.local"), headers("mesero@demo.local")
    created = client.post(BASE + "/orders", headers=manager, json=body()).json()
    url = BASE + "/orders/" + created["id"]
    first = client.patch(url, headers=kitchen, json={"status": "preparing", "expectedRevision": 1})
    assert first.status_code == 200 and first.json()["revision"] == 2
    stale = client.patch(url, headers=waiter, json={"status": "cancelled", "expectedRevision": 1})
    assert stale.status_code == 409
    for status, revision, actor in [("ready", 2, kitchen), ("served", 3, waiter)]:
        response = client.patch(url, headers=actor, json={"status": status, "expectedRevision": revision})
        assert response.status_code == 200, response.text
    assert client.post(BASE + "/tables/t1/checkout", headers=manager).status_code == 200
    history = client.get(url + "/history", headers=manager).json()
    assert history["revision"] == 5 and history["hasLegacyGap"] is False
    assert [event["toStatus"] for event in history["events"]] == [
        "new",
        "preparing",
        "ready",
        "served",
        "paid",
    ]
    assert [event["revision"] for event in history["events"]] == [1, 2, 3, 4, 5]
    assert history["events"][0]["actorName"] == "Gerente Demo"
    assert history["events"][1]["actorName"] == "Cocina Demo"
    assert all(event["occurredAt"] for event in history["events"])


def test_retry_after_payment_and_product_retirement_returns_original_order(client, headers):
    auth, data = headers(), body()
    created = client.post(BASE + "/orders", headers=auth, json=data).json()
    for status in ["preparing", "ready", "served"]:
        assert (
            client.patch(BASE + "/orders/" + created["id"], headers=auth, json={"status": status}).status_code
            == 200
        )
    assert client.post(BASE + "/tables/t1/checkout", headers=auth).status_code == 200
    client.delete(BASE + "/products/p1", headers=auth)
    replay = client.post(BASE + "/orders", headers=auth, json=data)
    assert replay.status_code == 201 and replay.json()["id"] == created["id"]
    assert replay.json()["status"] == "paid" and replay.json()["replayed"] is True
    tables = client.get(BASE + "/tables", headers=auth).json()
    assert next(row for row in tables if row["id"] == "t1")["status"] == "free"


def test_legacy_history_does_not_fabricate_creation_or_actor(client, headers):
    auth = headers()
    with client.app.state.database.sessions.begin() as db:
        db.add(
            Order(
                id="legacy-order",
                restaurant_id="demo",
                table_id="t1",
                item="Pedido anterior",
                quantity=1,
                total_cents=12000,
                status="new",
            )
        )
    url = BASE + "/orders/legacy-order"
    before = client.get(url + "/history", headers=auth).json()
    assert before == {"revision": 0, "events": [], "hasLegacyGap": True}
    response = client.patch(url, headers=auth, json={"status": "preparing", "expectedRevision": 0})
    assert response.status_code == 200 and response.json()["revision"] == 1
    after = client.get(url + "/history", headers=auth).json()
    assert after["hasLegacyGap"] is True and len(after["events"]) == 1
    assert after["events"][0]["fromStatus"] == "new"
    assert client.get(BASE + "/orders/missing/history", headers=auth).status_code == 404
    assert client.get("/api/restaurants/other/orders/legacy-order/history", headers=auth).status_code == 403


def test_floor_service_orders_share_the_revision_and_role_validation(client, headers):
    auth, data = headers(), body()
    created = client.post(BASE + "/orders", headers=auth, json=data).json()
    for status in ["preparing", "ready"]:
        client.patch(BASE + "/orders/" + created["id"], headers=auth, json={"status": status})
    state = client.get(BASE + "/floor-state", headers=auth).json()
    table = next(row for row in state["tables"] if row["id"] == "t1")
    service_order = next(row for row in table["serviceOrders"] if row["id"] == created["id"])
    assert service_order["revision"] == 3
    url = BASE + "/orders/" + created["id"]
    assert (
        client.patch(
            url,
            headers=headers("cocina@demo.local"),
            json={
                "status": "served",
                "expectedRevision": 3,
            },
        ).status_code
        == 403
    )
    assert (
        client.patch(
            url,
            headers=auth,
            json={
                "status": "served",
                "expectedRevision": -1,
            },
        ).status_code
        == 422
    )
