from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from restaurant_backend.services import reservations

BASE = "/api/restaurants/demo"


def test_booking_wall_time_keeps_the_same_utc_instant_after_sqlite_reload(client, headers):
    auth = headers()
    date = (datetime.now(UTC) + timedelta(days=4)).date().isoformat()
    response = client.post(
        BASE + "/reservations",
        headers=auth,
        json={
            "date": date,
            "time": "19:00",
            "guests": 2,
            "name": "Horario CDMX",
            "email": "hora@test.local",
            "tableId": "t1",
            "consent": True,
        },
    )
    assert response.status_code == 201, response.text
    created = response.json()
    loaded = next(
        row for row in client.get(BASE + "/reservations", headers=auth).json() if row["id"] == created["id"]
    )
    assert loaded["startsAt"] == created["startsAt"] and loaded["endsAt"] == created["endsAt"]
    instant = datetime.fromisoformat(loaded["startsAt"].replace("Z", "+00:00"))
    assert instant.astimezone(ZoneInfo("America/Mexico_City")).strftime("%Y-%m-%d %H:%M") == date + " 19:00"
    public = client.get("/public/reservations/" + created["id"], params={"token": created["token"]}).json()
    assert public["startsAt"] == created["startsAt"]
    assert reservations.booking_instant(datetime(2026, 12, 6, 14, 0)) == datetime(
        2026, 12, 6, 20, 0, tzinfo=UTC
    )
    assert reservations.booking_instant(instant) == instant


def test_arrival_and_table_retirement_use_the_booking_zone(client, headers, monkeypatch):
    auth = headers()
    monkeypatch.setattr(reservations, "utcnow", lambda: datetime(2026, 12, 6, 20, 30, tzinfo=UTC))
    response = client.post(
        BASE + "/reservations",
        headers=auth,
        json={
            "date": "2026-12-06",
            "time": "15:00",
            "guests": 2,
            "name": "Llegada CDMX",
            "email": "llegada@test.local",
            "tableId": "t1",
            "consent": True,
        },
    )
    assert response.status_code == 201, response.text
    row = response.json()
    # 15:00 CDMX is still future at 20:30 UTC (14:30 CDMX).
    assert client.delete(BASE + "/tables/t1", headers=auth).status_code == 409
    arrival = client.patch(BASE + "/reservations/" + row["id"], headers=auth, json={"status": "arrived"})
    assert arrival.status_code == 200, arrival.text
    assert arrival.json()["startsAt"] == row["startsAt"]
