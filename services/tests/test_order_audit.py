from concurrent.futures import ThreadPoolExecutor

BASE = "/api/restaurants/demo"


def create(client, auth):
    return client.post(
        BASE + "/orders", headers=auth, json={"tableId": "t1", "items": [{"productId": "p1", "quantity": 2}]}
    ).json()


def test_cancellation_requires_reason_and_service_role_without_fabricating_audit(client, headers):
    waiter = headers("mesero@demo.local")
    order = create(client, waiter)
    url = BASE + "/orders/" + order["id"]
    assert client.patch(url, headers=waiter, json={"status": "cancelled"}).status_code == 400
    assert client.patch(url, headers=waiter, json={"status": "cancelled", "reason": " "}).status_code == 400
    assert (
        client.patch(
            url, headers=headers("cocina@demo.local"), json={"status": "cancelled", "reason": "Error"}
        ).status_code
        == 403
    )
    history = client.get(url + "/history", headers=waiter).json()
    assert history["revision"] == 1 and len(history["events"]) == 1
    response = client.patch(
        url,
        headers=waiter,
        json={"status": "cancelled", "expectedRevision": 1, "reason": "  Error de captura  "},
    )
    assert response.status_code == 200
    history = client.get(url + "/history", headers=waiter).json()
    assert history["events"][-1]["reason"] == "Error de captura"
    assert history["events"][-1]["actorName"] == "Mesero Demo"


def test_two_sessions_cannot_cancel_the_same_revision_twice(client, headers):
    actors = [headers(), headers("mesero@demo.local")]
    order = create(client, actors[0])
    url = BASE + "/orders/" + order["id"]

    def cancel(index):
        return client.patch(
            url,
            headers=actors[index],
            json={"status": "cancelled", "expectedRevision": 1, "reason": "Motivo " + str(index)},
        ).status_code

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(cancel, range(2)))
    assert sorted(results) == [200, 409]
    history = client.get(url + "/history", headers=actors[0]).json()
    assert history["revision"] == 2 and len(history["events"]) == 2
    assert history["events"][-1]["reason"] == "Motivo " + str(results.index(200))


def test_account_audit_exposes_before_after_with_sold_price_snapshots(client, headers):
    auth = headers()
    order = create(client, auth)
    url = BASE + "/floor-visits/" + order["visitId"] + "/accounts"
    before = client.get(url, headers=auth).json()
    response = client.put(
        url,
        headers=auth,
        json={
            "expectedRevision": before["revision"],
            "expectedOrdersToken": before["ordersToken"],
            "reason": "Responsable de la cuenta",
            "accounts": [
                {
                    "id": "main",
                    "label": "Una persona",
                    "lines": [{"itemId": order["items"][0]["id"], "quantity": 2}],
                }
            ],
        },
    )
    assert response.status_code == 200
    product = next(row for row in client.get(BASE + "/products", headers=auth).json() if row["id"] == "p1")
    assert (
        client.patch(BASE + "/products/p1", headers=auth, json={**product, "priceCents": 15500}).status_code
        == 200
    )
    audit = client.get(url, headers=auth).json()["events"][0]
    assert audit["actorName"] == "Gerente Demo" and audit["reason"] == "Responsable de la cuenta"
    assert audit["details"]["before"][0]["label"] == "Cuenta principal"
    assert audit["details"]["after"][0]["label"] == "Una persona"
    assert audit["details"]["lines"][0]["priceCents"] == 12000
