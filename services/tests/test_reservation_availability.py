import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

from test_order_contract import normalized

from restaurant_backend.core.config import REPOSITORY_ROOT
from restaurant_backend.modules.booking.schemas import AvailableTable

BASE = "/api/restaurants/demo"


def criteria(**extra):
    return {
        "date": (datetime.now(UTC) + timedelta(days=4)).date().isoformat(),
        "time": "14:00",
        "guests": 2,
        **extra,
    }


def test_staff_and_public_share_capacity_and_availability_rules(client, headers):
    manager = headers()
    query = criteria()
    staff = client.get(BASE + "/reservation-availability", headers=manager, params=query)
    public = client.get("/public/restaurants/casa-demo/availability", params=query)
    assert staff.status_code == public.status_code == 200
    assert staff.json() == public.json()
    assert all(row["seats"] >= 2 for row in staff.json())
    assert (
        client.get(
            BASE + "/reservation-availability", headers=headers("cocina@demo.local"), params=query
        ).status_code
        == 403
    )
    assert (
        client.get(
            BASE + "/reservation-availability", headers=headers("cliente@demo.local"), params=query
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/restaurants/other/reservation-availability", headers=manager, params=query
        ).status_code
        == 403
    )
    assert client.get(BASE + "/reservation-availability", params=query).status_code == 401
    response = client.patch(
        BASE + "/floor-tables/t1/control",
        headers=manager,
        json={"expectedRevision": 0, "availability": "blocked", "reason": "Mesa en revisión"},
    )
    assert response.status_code == 200, response.text
    for path in (BASE + "/reservation-availability", "/public/restaurants/casa-demo/availability"):
        assert all(row["id"] != "t1" for row in client.get(path, headers=manager, params=query).json())
        assert client.get(path, headers=manager, params=criteria(guests=30)).json() == []
    for invalid in (criteria(guests=0), criteria(time="23:00"), criteria(time="bad")):
        assert client.get(
            BASE + "/reservation-availability", headers=manager, params=invalid
        ).status_code in (400, 422)


def test_two_channels_cannot_claim_the_same_table_and_capacity_cannot_be_lowered(client, headers):
    auth = headers()
    assert (
        client.patch(BASE + "/tables/t1", headers=auth, json={"label": "Mesa 1", "seats": 4}).status_code
        == 200
    )
    data = {
        **criteria(),
        "guests": 4,
        "name": "Reserva compartida",
        "email": "compartida@test.local",
        "tableId": "t1",
        "consent": True,
    }

    def reserve(path):
        return client.post(path, headers=auth, json=data)

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(reserve, [BASE + "/reservations", "/public/restaurants/casa-demo/reservations"])
        )
    assert sorted(row.status_code for row in results) == [201, 409]
    resize = client.patch(BASE + "/tables/t1", headers=auth, json={"label": "Mesa 1", "seats": 2})
    assert resize.status_code == 409, resize.text
    assert (
        next(row for row in client.get(BASE + "/tables", headers=auth).json() if row["id"] == "t1")["seats"]
        == 4
    )
    assert client.post(BASE + "/reservations", headers=auth, json={**data, "guests": True}).status_code == 422
    assert client.post(BASE + "/reservations", headers=auth, json={**data, "guests": 5}).status_code == 409


def test_availability_contract_matches_the_runtime_model(client):
    document = json.loads((REPOSITORY_ROOT / "docs/contracts/beta-openapi.yaml").read_text(encoding="utf-8"))
    assert normalized(document["components"]["schemas"]["ReservationAvailableTable"]) == normalized(
        AvailableTable.model_json_schema(by_alias=True)
    )
    assert "/api/restaurants/{restaurantId}/reservation-availability" in document["paths"]
    assert "/api/restaurants/{rid}/reservation-availability" in client.get("/openapi.json").json()["paths"]
