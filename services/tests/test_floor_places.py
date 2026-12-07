BASE = "/api/restaurants/demo"


def visit(client, auth):
    return next(
        t for t in client.get(BASE + "/floor-state", headers=auth).json()["tables"] if t["id"] == "t1"
    )["activeVisit"]


def prepare(client, auth, served=False):
    result = client.post(
        BASE + "/orders", headers=auth, json={"tableId": "t1", "items": [{"productId": "p1", "quantity": 1}]}
    ).json()
    current = visit(client, auth)
    assert (
        client.patch(
            BASE + "/floor-visits/" + current["id"], headers=auth, json={"guestCount": 2}
        ).status_code
        == 200
    )
    if served:
        for status in ["preparing", "ready", "served"]:
            assert (
                client.patch(
                    BASE + "/orders/" + result["id"], headers=auth, json={"status": status}
                ).status_code
                == 200
            )
    return BASE + "/floor-visits/" + current["id"] + "/places"


def test_places_persist_are_manual_and_do_not_change_orders(client, headers):
    auth = headers()
    path = prepare(client, auth, True)
    orders = client.get(BASE + "/orders", headers=auth).json()
    assert visit(client, auth)["visual"] is None
    data = {
        "expectedRevision": 0,
        "places": [{"place": 1, "state": "eating"}, {"place": 2, "state": "dirty"}],
    }
    assert client.put(path, headers=auth, json=data).status_code == 200
    saved = visit(client, auth)["visual"]
    assert saved["places"] == data["places"] and saved["source"] == "manual" and saved["updatedAt"]
    assert client.put(path, headers=auth, json=data).status_code == 409
    assert visit(client, auth)["visual"] == saved
    assert client.get(BASE + "/orders", headers=auth).json() == orders
    data["expectedRevision"], data["places"][1]["state"] = 1, "clear"
    assert client.put(path, headers=auth, json=data).status_code == 200
    assert visit(client, auth)["visual"]["places"][1]["state"] == "clear"
    assert client.post(BASE + "/tables/t1/checkout", headers=auth).status_code == 200
    assert client.put(path, headers=auth, json=data).status_code == 409
    client.post(BASE + "/tables/t1/occupy", headers=auth)
    assert visit(client, auth)["visual"] is None


def test_places_require_count_delivery_valid_indices_and_permissions(client, headers):
    auth = headers()
    path = prepare(client, auth)
    data = {"expectedRevision": 0, "places": [{"place": 1, "state": "dirty"}]}
    assert client.put(path, headers=auth, json=data).status_code == 409
    data["places"][0]["state"] = "waiting"
    assert client.put(path, headers=headers("cocina@demo.local"), json=data).status_code == 403
    assert client.put(path.replace("/demo/", "/other/"), headers=auth, json=data).status_code == 403
    for places in [
        [{"place": 3, "state": "waiting"}],
        [data["places"][0]] * 2,
        [{"place": 0, "state": "waiting"}],
        [{"place": 1, "state": "angry"}],
    ]:
        assert client.put(path, headers=auth, json={**data, "places": places}).status_code == 422
    assert client.put(path, headers=headers("mesero@demo.local"), json=data).status_code == 200


def test_places_prevent_count_shrink_until_observations_removed(client, headers):
    auth = headers()
    path = prepare(client, auth)
    assert (
        client.put(
            path, headers=auth, json={"expectedRevision": 0, "places": [{"place": 2, "state": "waiting"}]}
        ).status_code
        == 200
    )
    for count in [1, None]:
        assert (
            client.patch(path.removesuffix("/places"), headers=auth, json={"guestCount": count}).status_code
            == 409
        )
    assert client.put(path, headers=auth, json={"expectedRevision": 1, "places": []}).status_code == 200
    assert (
        client.patch(path.removesuffix("/places"), headers=auth, json={"guestCount": None}).status_code == 200
    )
    assert (
        client.put(
            path, headers=auth, json={"expectedRevision": 2, "places": [{"place": 1, "state": "waiting"}]}
        ).status_code
        == 422
    )
