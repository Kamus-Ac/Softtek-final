from uuid import uuid4

BASE = "/api/restaurants/demo"


def serve(client, auth, oid):
    for status in ("preparing", "ready", "served"):
        assert client.patch(BASE + "/orders/" + oid, headers=auth, json={"status": status}).status_code == 200


def order(client, auth, table, quantity):
    response = client.post(
        BASE + "/orders",
        headers=auth,
        json={"tableId": table, "items": [{"productId": "p1", "quantity": quantity}]},
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_cash_close_splits_methods_refunds_products_and_staff(client, headers):
    auth = headers()
    empty = client.get(BASE + "/reports/cash-close", headers=auth).json()
    assert empty["grossSalesCents"] == 0 and empty["averageTicketCents"] is None

    mixed = order(client, auth, "t1", 2)
    accounts = BASE + "/floor-visits/" + mixed["visitId"] + "/accounts"
    view = client.get(accounts, headers=auth).json()
    paid = client.post(
        accounts + "/main/payments",
        headers=auth,
        json={
            "clientRequestId": str(uuid4()),
            "expectedRevision": view["revision"],
            "expectedOrdersToken": view["ordersToken"],
            "reason": "Pago mixto",
            "parts": [{"method": "cash", "amountCents": 4000}, {"method": "card", "amountCents": 20000}],
        },
    )
    assert paid.status_code == 201, paid.text
    serve(client, auth, mixed["id"])
    assert client.post(BASE + "/tables/t1/checkout", headers=auth).status_code == 200

    quick = order(client, auth, "t2", 1)
    serve(client, auth, quick["id"])
    assert client.post(BASE + "/tables/t2/checkout", headers=auth).status_code == 200

    payment = client.get(accounts, headers=auth).json()["payments"][1]
    refund = client.post(
        BASE + "/floor-visits/" + mixed["visitId"] + "/payments/" + payment["id"] + "/refund",
        headers=auth,
        json={"clientRequestId": str(uuid4()), "amountCents": 5000, "reason": "Cortesía"},
    )
    assert refund.status_code == 201, refund.text

    report = client.get(BASE + "/reports/cash-close", headers=auth).json()
    assert report["paidOrders"] == 2 and report["closedVisits"] == 2
    assert report["grossSalesCents"] == 36000
    assert report["refundsCents"] == 5000 and report["netSalesCents"] == 31000
    methods = {row["method"]: row["totalCents"] for row in report["byMethod"]}
    assert methods == {"cash": 16000, "card": 20000, "transfer": 0}
    assert report["quickCheckoutCents"] == 12000
    assert report["collectedCents"] == 31000
    assert report["averageTicketCents"] == 18000
    assert report["byProduct"][0]["quantity"] == 3 and report["byProduct"][0]["totalCents"] == 36000
    assert sum(row["totalCents"] for row in report["byStaff"]) == 36000

    other_day = client.get(BASE + "/reports/cash-close?date=2020-01-01", headers=auth).json()
    assert other_day["grossSalesCents"] == 0 and other_day["date"] == "2020-01-01"


def test_cash_close_is_manager_only(client, headers):
    assert client.get(BASE + "/reports/cash-close", headers=headers("mesero@demo.local")).status_code == 403
    assert client.get(BASE + "/reports/cash-close?date=no", headers=headers()).status_code == 422


def test_cash_close_matches_documented_contract(client, headers):
    import json

    from restaurant_backend.core.config import REPOSITORY_ROOT

    doc = json.loads((REPOSITORY_ROOT / "docs/contracts/beta-openapi.yaml").read_text(encoding="utf-8"))
    schema = doc["components"]["schemas"]["CashClose"]
    report = client.get(BASE + "/reports/cash-close", headers=headers()).json()
    assert set(schema["required"]) <= set(report) <= set(schema["properties"])
    assert "get" in doc["paths"]["/api/restaurants/{restaurantId}/reports/cash-close"]
