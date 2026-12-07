from concurrent.futures import ThreadPoolExecutor

from test_floor_meal import state
from test_kitchen_production import BASE, act, create

from restaurant_backend.database.models import User


def current(client, auth, oid):
    return next(row for row in client.get(BASE + "/orders", headers=auth).json() if row["id"] == oid)


def test_partial_counts_in_floor_preserve_sale_and_manual_observations(client, headers):
    admin, chef, waiter = headers(), headers("cocina@demo.local"), headers("mesero@demo.local")
    order = create(client, admin)
    sold = order["items"]

    def summary():
        table = state(client, admin)
        row = next(row for row in table["serviceOrders"] if row["id"] == order["id"])
        return table, row

    table, row = summary()
    assert row["readyPreparations"] is None and row["servedPreparations"] is None
    for action in ("prepare", "ready"):
        response = act(client, chef, order, action)
        assert response.status_code == 200, response.text
        order = response.json()
    table, row = summary()
    assert row["status"] == "preparing" and row["readyPreparations"] == 1
    assert row["revision"] == order["revision"] and row["servedPreparations"] == 0
    order = act(client, waiter, order, "serve").json()
    table, row = summary()
    assert row["readyPreparations"] == 0 and row["servedPreparations"] == 1
    assert table["activeVisit"]["meal"] is None and table["activeVisit"]["visual"] is None
    assert order["items"] == sold and order["totalCents"] == 31000
    order = act(client, admin, order, "recover", fromStatus="served", reason="Entrega equivocada").json()
    table, row = summary()
    assert row["readyPreparations"] == 1 and row["servedPreparations"] == 0
    assert table["activeVisit"]["meal"] is None
    for status in ("ready", "served"):
        response = client.patch(
            BASE + "/orders/" + order["id"],
            headers=admin,
            json={"expectedRevision": order["revision"], "status": status},
        )
        assert response.status_code == 200, response.text
        order = response.json()
    assert client.post(BASE + "/tables/t1/checkout", headers=admin).status_code == 200
    assert not any(row["id"] == order["id"] for row in state(client, admin)["serviceOrders"])


def test_two_stations_serialize_same_revision_and_capture_actor_name(client, headers):
    admin, chef = headers(), headers("cocina@demo.local")
    order = create(client, admin)

    def prepare(component):
        return act(client, chef, order, "prepare", component=component)

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(prepare, ("base", "extra-cheese")))
    assert sorted(response.status_code for response in responses) == [200, 409]
    order = current(client, admin, order["id"])
    retry = next(line["componentId"] for line in order["production"]["lines"] if line["pending"] == 2)
    response = act(client, chef, order, "prepare", component=retry)
    assert response.status_code == 200, response.text
    order = response.json()
    assert order["production"]["preparing"] == 2 and order["production"]["pending"] == 2
    events = client.get(BASE + "/orders/" + order["id"] + "/production-history", headers=admin).json()
    actor_name = events[0]["actorName"]
    with client.app.state.database.sessions.begin() as db:
        db.get(User, events[0]["actorId"]).name = "Nombre posterior"
    assert client.get(BASE + "/orders/" + order["id"] + "/production-history", headers=admin).json() == events
    assert actor_name != "Nombre posterior"
