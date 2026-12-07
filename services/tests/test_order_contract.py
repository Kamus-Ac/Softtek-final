"""Keep the beta ordering contract aligned with the executing API, not /api/v1."""

import json
from uuid import uuid4

from restaurant_backend.core.config import REPOSITORY_ROOT
from restaurant_backend.modules.ordering.schemas import (
    HistoryResponse,
    OrderEventResponse,
    OrderTransition,
    RequestReceiptResponse,
)
from restaurant_backend.schemas.inputs import OrderInput


def document():
    return json.loads((REPOSITORY_ROOT / "docs/contracts/beta-openapi.yaml").read_text(encoding="utf-8"))


def normalized(schema):
    """Ignore presentation and normalize Pydantic's nullable representation."""
    if isinstance(schema, list):
        return [normalized(value) for value in schema]
    if not isinstance(schema, dict):
        return schema
    result = {
        key: normalized(value)
        for key, value in schema.items()
        if key not in {"title", "description", "default", "$defs"}
    }
    if "anyOf" in result and len(result["anyOf"]) == 2 and {"type": "null"} in result["anyOf"]:
        parts = result.pop("anyOf")
        value = next(part for part in parts if part != {"type": "null"})
        result.update(value)
        result["type"] = [value["type"], "null"]
    return result


def test_documented_revision_receipt_and_history_match_runtime_models(client):
    doc = document()
    schemas = doc["components"]["schemas"]
    runtime = client.get("/openapi.json").json()
    for saved, model in [
        ("OrderTransition", OrderTransition),
        ("OrderEvent", OrderEventResponse),
        ("OrderReceipt", RequestReceiptResponse),
    ]:
        assert normalized(schemas[saved]) == normalized(model.model_json_schema(by_alias=True))
    actual_history = normalized(HistoryResponse.model_json_schema(by_alias=True))
    actual_history["properties"]["events"]["items"] = {"$ref": "#/components/schemas/OrderEvent"}
    assert normalized(schemas["OrderHistory"]) == actual_history
    expected_input = OrderInput.model_json_schema(by_alias=True)["properties"]["clientRequestId"]
    assert normalized(schemas["Order"]["properties"]["clientRequestId"]) == normalized(expected_input)
    root = "/api/restaurants/{restaurantId}"
    for saved, actual in [
        (root + "/orders/{id}/history", "/api/restaurants/{rid}/orders/{oid}/history"),
        (root + "/order-requests/{requestId}", "/api/restaurants/{rid}/order-requests/{request_id}"),
    ]:
        assert "get" in doc["paths"][saved] and "get" in runtime["paths"][actual]
    transition = doc["paths"][root + "/orders/{id}"]["patch"]
    assert transition["requestBody"]["content"]["application/json"]["schema"] == {
        "$ref": "#/components/schemas/OrderTransition"
    }


def test_order_responses_and_receipts_cover_the_serialized_snapshots(client, headers):
    auth = headers()
    key = str(uuid4())
    data = {"tableId": "t1", "clientRequestId": key, "items": [{"productId": "p1", "quantity": 2}]}
    response = client.post("/api/restaurants/demo/orders", headers=auth, json=data)
    assert response.status_code == 201
    saved = response.json()
    schemas = document()["components"]["schemas"]
    order_schema = schemas["OrderResponse"]
    assert set(order_schema["required"]) <= set(saved) <= set(order_schema["properties"])
    for line in saved["items"]:
        line_schema = schemas["OrderLineSnapshot"]
        assert set(line_schema["required"]) <= set(line) <= set(line_schema["properties"])
    replay = client.post("/api/restaurants/demo/orders", headers=auth, json=data).json()
    assert replay["id"] == saved["id"] and replay["replayed"] is True
    receipt = client.get("/api/restaurants/demo/order-requests/" + key, headers=auth).json()
    assert set(receipt) == set(schemas["OrderReceipt"]["properties"])
    history = client.get("/api/restaurants/demo/orders/" + saved["id"] + "/history", headers=auth).json()
    assert set(history) == set(schemas["OrderHistory"]["properties"])
    assert set(history["events"][0]) == set(schemas["OrderEvent"]["properties"])
