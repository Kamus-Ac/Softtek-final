import json
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

from restaurant_backend.core.config import REPOSITORY_ROOT
from restaurant_backend.modules.ordering.payments_schemas import PaymentInput, RefundInput

BASE = "/api/restaurants/demo"


def prepare(client, auth):
    order = client.post(
        BASE + "/orders", headers=auth, json={"tableId": "t1", "items": [{"productId": "p1", "quantity": 2}]}
    ).json()
    account_url = BASE + "/floor-visits/" + order["visitId"] + "/accounts"
    return order, account_url, account_url + "/main/payments"


def body(view, amount=10000, key=None):
    return {
        "clientRequestId": key or str(uuid4()),
        "expectedRevision": view["revision"],
        "expectedOrdersToken": view["ordersToken"],
        "reason": "Abono solicitado",
        "parts": [{"method": "cash", "amountCents": amount}],
    }


def serve(client, auth, oid):
    for status in ("preparing", "ready", "served"):
        assert client.patch(BASE + "/orders/" + oid, headers=auth, json={"status": status}).status_code == 200


def test_demo_mixed_partial_payment_prevents_early_checkout_and_preserves_orders(client, headers):
    auth = headers()
    order, account_url, pay_url = prepare(client, auth)
    current = client.get(account_url, headers=auth).json()
    data = body(current)
    data["parts"] = [{"method": "cash", "amountCents": 4000}, {"method": "card", "amountCents": 6000}]
    first = client.post(pay_url, headers=auth, json=data)
    assert first.status_code == 201, first.text
    current = client.get(account_url, headers=auth).json()
    assert current["paidCents"] == 10000 and current["balanceCents"] == 14000
    assert len(current["payments"]) == 2 and current["paymentMode"] == "demo"
    assert client.post(BASE + "/tables/t1/checkout", headers=auth).status_code == 409
    assert client.get(BASE + "/orders", headers=auth).json() == [order]
    assert client.post(pay_url, headers=auth, json=body(current, 14000)).status_code == 201
    assert client.post(BASE + "/tables/t1/checkout", headers=auth).status_code == 409
    serve(client, auth, order["id"])
    checkout = client.post(BASE + "/tables/t1/checkout", headers=auth)
    assert checkout.status_code == 200 and checkout.json()["paymentMode"] == "demo-mixed"
    assert checkout.json()["totalCents"] == 24000
    closed = client.get(account_url, headers=auth).json()
    assert closed["closed"] and closed["balanceCents"] == 0 and closed["paidCents"] == 24000
    assert client.get(BASE + "/reports", headers=auth).json()["revenueCents"] == 24000
    assert client.get(BASE + "/orders", headers=auth).json()[0]["items"] == order["items"]


def test_payment_retries_and_receipts_are_scoped_and_idempotent_even_after_close(client, headers):
    auth = headers()
    order, account_url, pay_url = prepare(client, auth)
    data = body(client.get(account_url, headers=auth).json(), 24000)
    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(lambda _: client.post(pay_url, headers=auth, json=data), range(2)))
    assert all(result.status_code == 201 for result in results)
    assert results[0].json()["entryIds"] == results[1].json()["entryIds"]
    current = client.get(account_url, headers=auth).json()
    assert len(current["payments"]) == 1 and current["paidCents"] == 24000
    receipt = BASE + "/account-requests/" + data["clientRequestId"]
    assert client.get(receipt, headers=auth).json()["entryIds"] == results[0].json()["entryIds"]
    waiter = headers("mesero@demo.local")
    assert client.get(receipt, headers=waiter).status_code == 404
    assert client.post(pay_url, headers=waiter, json=data).status_code == 409
    altered = {**data, "reason": "Contenido diferente"}
    assert client.post(pay_url, headers=auth, json=altered).status_code == 409
    serve(client, auth, order["id"])
    client.post(BASE + "/tables/t1/checkout", headers=auth)
    assert client.post(pay_url, headers=auth, json=data).json()["replayed"] is True
    assert len(client.get(account_url, headers=auth).json()["payments"]) == 1


def test_concurrent_overpayment_is_rejected(client, headers):
    auth = headers()
    _, account_url, pay_url = prepare(client, auth)
    view = client.get(account_url, headers=auth).json()
    with ThreadPoolExecutor(max_workers=2) as executor:
        codes = list(
            executor.map(
                lambda _: client.post(pay_url, headers=auth, json=body(view, 16000)).status_code, range(2)
            )
        )
    assert sorted(codes) == [201, 409]
    assert client.get(account_url, headers=auth).json()["paidCents"] == 16000


def test_refund_is_linked_authorized_bounded_and_updates_net_sales_without_reopening(client, headers):
    auth = headers()
    order, account_url, pay_url = prepare(client, auth)
    paid = client.post(
        pay_url, headers=auth, json=body(client.get(account_url, headers=auth).json(), 24000)
    ).json()
    serve(client, auth, order["id"])
    assert client.post(BASE + "/tables/t1/checkout", headers=auth).status_code == 200
    url = BASE + "/floor-visits/" + order["visitId"] + "/payments/" + paid["entryIds"][0] + "/refund"
    data = {"clientRequestId": str(uuid4()), "amountCents": 5000, "reason": "Ajuste autorizado"}
    assert client.post(url, headers=headers("mesero@demo.local"), json=data).status_code == 403
    returned = client.post(url, headers=auth, json=data)
    assert returned.status_code == 201, returned.text
    assert client.post(url, headers=auth, json=data).json()["replayed"] is True
    assert (
        client.post(
            url, headers=auth, json={**data, "clientRequestId": str(uuid4()), "amountCents": 20000}
        ).status_code
        == 409
    )
    state = client.get(account_url, headers=auth).json()
    assert state["closed"] and state["balanceCents"] == 0 and state["paidCents"] == 19000
    assert state["payments"][0]["refundableCents"] == 19000
    assert state["payments"][1]["refundedPaymentId"] == paid["entryIds"][0]
    assert client.get(BASE + "/reports", headers=auth).json()["revenueCents"] == 19000
    assert (
        next(table for table in client.get(BASE + "/tables", headers=auth).json() if table["id"] == "t1")[
            "status"
        ]
        == "free"
    )
    assert client.get(BASE + "/orders", headers=auth).json()[0]["status"] == "paid"


def test_changes_require_refunding_net_deposits_and_preclose_refunds_do_not_reduce_sales_twice(
    client, headers
):
    auth = headers()
    order, account_url, pay_url = prepare(client, auth)
    current = client.get(account_url, headers=auth).json()
    response = client.post(pay_url, headers=auth, json=body(current, 10000)).json()
    assert (
        client.patch(
            BASE + "/orders/" + order["id"],
            headers=auth,
            json={"status": "cancelled", "reason": "Cancelar con abonos"},
        ).status_code
        == 409
    )
    assert (
        client.post(
            BASE + "/orders/" + order["id"] + "/transfer",
            headers=auth,
            json={"expectedRevision": 1, "destinationTableId": "t2", "reason": "Mover"},
        ).status_code
        == 409
    )
    assert (
        client.put(
            account_url,
            headers=auth,
            json={
                "expectedRevision": 0,
                "expectedOrdersToken": current["ordersToken"],
                "reason": "Separar",
                "accounts": [
                    {
                        "id": "main",
                        "label": "Cambio",
                        "lines": [{"itemId": order["items"][0]["id"], "quantity": 2}],
                    }
                ],
            },
        ).status_code
        == 409
    )
    refund_url = (
        BASE + "/floor-visits/" + order["visitId"] + "/payments/" + response["entryIds"][0] + "/refund"
    )
    assert (
        client.post(
            refund_url,
            headers=auth,
            json={"clientRequestId": str(uuid4()), "amountCents": 10000, "reason": "Devolver anticipo"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            pay_url, headers=auth, json=body(client.get(account_url, headers=auth).json(), 24000)
        ).status_code
        == 201
    )
    serve(client, auth, order["id"])
    assert client.post(BASE + "/tables/t1/checkout", headers=auth).status_code == 200
    assert client.get(BASE + "/reports", headers=auth).json()["revenueCents"] == 24000


def test_payment_validation_permissions_and_contract_match(client, headers):
    auth = headers()
    _, account_url, pay_url = prepare(client, auth)
    view = client.get(account_url, headers=auth).json()
    data = body(view)
    assert client.post(pay_url, headers=headers("cocina@demo.local"), json=data).status_code == 403
    assert client.post(pay_url.replace("/demo/", "/other/"), headers=auth, json=data).status_code == 403
    for amount in (0, -1, True, 1.5):
        invalid = body(view)
        invalid["parts"][0]["amountCents"] = amount
        assert client.post(pay_url, headers=auth, json=invalid).status_code == 422
    assert client.post(pay_url, headers=auth, json={**data, "reason": " "}).status_code == 422
    assert (
        client.post(pay_url, headers=auth, json={**data, "expectedOrdersToken": "0" * 64}).status_code == 409
    )
    doc = json.loads((REPOSITORY_ROOT / "docs/contracts/beta-openapi.yaml").read_text(encoding="utf-8"))
    for model in (PaymentInput, RefundInput):
        actual = model.model_json_schema(by_alias=True, ref_template="#/components/schemas/Ordering{model}")
        for name, definition in actual.pop("$defs", {}).items():
            assert doc["components"]["schemas"]["Ordering" + name] == definition
        assert doc["components"]["schemas"]["Ordering" + model.__name__] == actual
