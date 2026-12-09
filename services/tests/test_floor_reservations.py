from datetime import datetime, timedelta

from test_reservation_changes import BASE, booking

from restaurant_backend.modules.floor import service as floor_service
from restaurant_backend.services.reservations import booking_instant


def floor_table(client, auth, tid="t1"):
    rows = client.get(BASE + "/floor-state", headers=auth).json()["tables"]
    return next(row for row in rows if row["id"] == tid)


def test_floor_state_announces_only_the_next_confirmed_reservation_in_window(client, headers, monkeypatch):
    auth = headers()
    row = booking(client, auth, name="Reserva próxima")
    starts = booking_instant(datetime.fromisoformat(row["startsAt"]))

    monkeypatch.setattr(floor_service, "utcnow", lambda: starts - timedelta(hours=5))
    assert floor_table(client, auth)["upcomingReservation"] is None

    monkeypatch.setattr(floor_service, "utcnow", lambda: starts - timedelta(hours=1))
    upcoming = floor_table(client, auth)["upcomingReservation"]
    assert upcoming["id"] == row["id"]
    assert upcoming["name"] == "Reserva próxima"
    assert upcoming["guests"] == 2
    assert datetime.fromisoformat(upcoming["startsAt"]) == starts
    assert floor_table(client, auth, "t4")["upcomingReservation"] is None

    # Durante la franja reservada sigue visible mientras nadie llegue.
    monkeypatch.setattr(floor_service, "utcnow", lambda: starts + timedelta(minutes=15))
    assert floor_table(client, auth)["upcomingReservation"]["id"] == row["id"]

    cancelled = client.patch(
        BASE + "/reservations/" + row["id"],
        headers=auth,
        json={"status": "cancelled", "expectedVersion": row["version"]},
    )
    assert cancelled.status_code == 200, cancelled.text
    assert floor_table(client, auth)["upcomingReservation"] is None
