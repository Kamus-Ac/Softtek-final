import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

from test_order_contract import normalized

from restaurant_backend.core.config import REPOSITORY_ROOT
from restaurant_backend.modules.booking.schemas import ReservationSchedule, ReservationTransition
from restaurant_backend.services import reservations

BASE = "/api/restaurants/demo"


def booking(client, auth, **extra):
    response = client.post(
        BASE + "/reservations",
        headers=auth,
        json={
            "date": (datetime.now(UTC) + timedelta(days=3)).date().isoformat(),
            "time": "14:00",
            "guests": 2,
            "tableId": "t1",
            "name": "Ana cambios",
            "email": "ana@cambios.test",
            "consent": True,
            **extra,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def schedule(row, **extra):
    return {
        "date": reservations.booking_instant(datetime.fromisoformat(row["startsAt"]))
        .astimezone(reservations.BUSINESS_ZONE)
        .date()
        .isoformat(),
        "time": "16:00",
        "guests": row["guests"],
        "tableId": row["tableId"],
        "expectedVersion": row["version"],
        **extra,
    }


def test_schedule_reuses_own_table_and_public_confirmation_keeps_identity(client, headers):
    auth = headers()
    row = booking(client, auth)
    loaded = client.get(BASE + "/reservations", headers=auth).json()[0]
    assert loaded["version"] == row["version"]
    criteria = {
        key: value for key, value in schedule(row, time="14:00").items() if key in {"date", "time", "guests"}
    }
    assert not any(
        t["id"] == "t1"
        for t in client.get("/public/restaurants/casa-demo/availability", params=criteria).json()
    )
    assert any(
        t["id"] == "t1"
        for t in client.get(
            BASE + "/reservation-availability", headers=auth, params={**criteria, "reservationId": row["id"]}
        ).json()
    )
    response = client.put(BASE + "/reservations/" + row["id"] + "/schedule", headers=auth, json=schedule(row))
    assert response.status_code == 200, response.text
    changed = response.json()
    assert changed["version"] != row["version"] and changed["id"] == row["id"]
    public = client.get("/public/reservations/" + row["id"], params={"token": row["token"]}).json()
    assert public["startsAt"] == changed["startsAt"] and public["version"] == changed["version"]
    assert len(client.get(BASE + "/mail", headers=auth).json()) == 2
    assert (
        client.put(
            BASE + "/reservations/" + row["id"] + "/schedule", headers=auth, json=schedule(row, time="18:00")
        ).status_code
        == 409
    )
    assert (
        client.put(
            BASE + "/reservations/" + row["id"] + "/schedule", headers=auth, json=schedule(changed)
        ).status_code
        == 400
    )


def test_concurrent_reschedules_have_one_winner_and_cannot_overwrite_cancellation(client, headers):
    auth = headers()
    row = booking(client, auth)
    url = BASE + "/reservations/" + row["id"]
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(
                lambda time: client.put(url + "/schedule", headers=auth, json=schedule(row, time=time)),
                ["16:00", "18:00"],
            )
        )
    assert sorted(r.status_code for r in results) == [200, 409]
    winner = next(r.json() for r in results if r.status_code == 200)
    assert (
        client.patch(
            url, headers=auth, json={"status": "cancelled", "expectedVersion": row["version"]}
        ).status_code
        == 409
    )
    assert (
        client.post("/public/reservations/" + row["id"] + "/cancel", json={"token": row["token"]}).status_code
        == 200
    )
    assert client.put(url + "/schedule", headers=auth, json=schedule(winner, time="20:00")).status_code == 409
    assert len(client.get(BASE + "/mail", headers=auth).json()) == 2


def test_arrival_checks_time_blocking_and_creates_one_visit_with_declared_reservation_count(
    client, headers, monkeypatch
):
    auth = headers()
    monkeypatch.setattr(reservations, "utcnow", lambda: datetime(2026, 12, 6, 20, 30, tzinfo=UTC))
    row = booking(client, auth, date="2026-12-06", time="15:00")
    url = BASE + "/reservations/" + row["id"]
    patch = {"status": "arrived", "expectedVersion": row["version"]}
    assert (
        client.patch(
            BASE + "/floor-tables/t1/control",
            headers=auth,
            json={"expectedRevision": 0, "availability": "blocked", "reason": "Revisión"},
        ).status_code
        == 200
    )
    assert client.patch(url, headers=auth, json=patch).status_code == 409
    assert (
        client.patch(
            BASE + "/floor-tables/t1/control",
            headers=auth,
            json={"expectedRevision": 1, "availability": "ready"},
        ).status_code
        == 200
    )
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: client.patch(url, headers=auth, json=patch), range(2)))
    assert sorted(r.status_code for r in results) == [200, 409]
    floor = client.get(BASE + "/floor-state", headers=auth).json()
    table = next(t for t in floor["tables"] if t["id"] == "t1")
    assert table["status"] == "occupied"
    assert table["activeVisit"]["guestCount"] == 2
    assert table["activeVisit"]["guestSource"] == "reservation"
    # A subsequent manual declaration remains explicit and is not overwritten by another arrival.
    assert (
        client.patch(
            BASE + "/floor-visits/" + table["activeVisit"]["id"], headers=auth, json={"guestCount": 1}
        ).status_code
        == 200
    )
    assert client.patch(url, headers=auth, json=patch).status_code == 409
    assert client.post(BASE + "/tables/t1/checkout", headers=auth).status_code == 200
    assert (
        next(r for r in client.get(BASE + "/reservations", headers=auth).json() if r["id"] == row["id"])[
            "status"
        ]
        == "completed"
    )


def test_schedule_obeys_roles_capacity_and_table_conflicts(client, headers):
    auth = headers()
    row = booking(client, auth)
    url = BASE + "/reservations/" + row["id"] + "/schedule"
    assert client.put(url, json=schedule(row)).status_code == 401
    assert client.put(url, headers=headers("cocina@demo.local"), json=schedule(row)).status_code == 403
    assert client.put(url, headers=headers("cliente@demo.local"), json=schedule(row)).status_code == 403
    assert client.put(url, headers=auth, json=schedule(row, expectedVersion="invalid")).status_code == 422
    assert client.put(url, headers=auth, json=schedule(row, guests=3)).status_code == 409
    booking(client, auth, time="16:00")
    assert client.put(url, headers=auth, json=schedule(row)).status_code == 409
    assert (
        client.get(
            BASE + "/reservation-availability",
            headers=auth,
            params={"date": schedule(row)["date"], "time": "14:00", "guests": 2, "reservationId": "missing"},
        ).status_code
        == 404
    )
    assert (
        client.put(url, headers=headers("mesero@demo.local"), json=schedule(row, time="18:00")).status_code
        == 200
    )


def test_booking_change_contract_models_match(client):
    document = json.loads((REPOSITORY_ROOT / "docs/contracts/beta-openapi.yaml").read_text(encoding="utf-8"))
    for name, model in [
        ("ReservationTransition", ReservationTransition),
        ("ReservationSchedule", ReservationSchedule),
    ]:
        assert normalized(document["components"]["schemas"][name]) == normalized(
            model.model_json_schema(by_alias=True)
        )
    assert (
        "/api/restaurants/{rid}/reservations/{reservation_id}/schedule"
        in client.get("/openapi.json").json()["paths"]
    )
