BASE = "/api/restaurants/demo"


def observe(client, auth, table, action):
    response = client.post(BASE + "/vision/observe", headers=auth, json={"tableId": table, "action": action})
    assert response.status_code == 200, response.text
    return response.json()


def test_service_report_tracks_first_service_and_vision_alerts(client, headers):
    auth = headers()
    empty = client.get(BASE + "/reports/service", headers=auth).json()
    assert empty["visits"] == 0 and empty["averageFirstServiceSeconds"] is None and empty["tables"] == []

    for action in ["arrive", "wait", "wait"]:
        observe(client, auth, "t1", action)
    pending = client.get(BASE + "/reports/service", headers=auth).json()
    assert pending["alerts"] == 1 and pending["pendingAlerts"] == 1
    assert pending["recentAlerts"][0]["label"] and pending["recentAlerts"][0]["acknowledgedAt"] is None

    observe(client, auth, "t1", "attend")
    order = client.post(
        BASE + "/orders", headers=auth, json={"tableId": "t2", "items": [{"productId": "p1", "quantity": 1}]}
    )
    assert order.status_code == 201, order.text

    report = client.get(BASE + "/reports/service", headers=auth).json()
    assert report["visits"] == 2 and report["servedVisits"] == 2
    assert report["alerts"] == 1 and report["acknowledgedAlerts"] == 1 and report["pendingAlerts"] == 0
    assert report["averageResponseSeconds"] is not None
    first = report["tables"][0]
    assert first["tableId"] == "t1" and first["alerts"] == 1 and first["visits"] == 1
    assert sum(row["alerts"] for row in report["alertsByHour"]) == 1
    assert report["thresholdSeconds"] > 0

    other = client.get(BASE + "/reports/service?date=2020-01-01", headers=auth).json()
    assert other["visits"] == 0 and other["alerts"] == 0


def test_service_report_is_manager_only(client, headers):
    assert client.get(BASE + "/reports/service", headers=headers("mesero@demo.local")).status_code == 403


def test_service_report_matches_documented_contract(client, headers):
    import json

    from restaurant_backend.core.config import REPOSITORY_ROOT

    doc = json.loads((REPOSITORY_ROOT / "docs/contracts/beta-openapi.yaml").read_text(encoding="utf-8"))
    schema = doc["components"]["schemas"]["ServiceReport"]
    auth = headers()
    for action in ["arrive", "wait", "wait"]:
        observe(client, auth, "t1", action)
    report = client.get(BASE + "/reports/service", headers=auth).json()
    assert set(report) == set(schema["properties"])
    table = schema["properties"]["tables"]["items"]["properties"]
    alert = schema["properties"]["recentAlerts"]["items"]["properties"]
    assert set(report["tables"][0]) == set(table) and set(report["recentAlerts"][0]) == set(alert)
    assert "get" in doc["paths"]["/api/restaurants/{restaurantId}/reports/service"]
