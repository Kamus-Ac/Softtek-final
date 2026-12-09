from test_floor_layout import payload


def test_public_floor_shows_live_occupancy_without_private_details(client, headers):
    auth = headers()
    assert (
        client.put("/api/restaurants/demo/floor-layout", headers=auth, json=payload("t4")).status_code == 200
    )
    response = client.get("/public/restaurants/casa-demo/floor")
    assert response.status_code == 200, response.text
    data = response.json()
    # Semilla: 3 de 6 mesas libres (t1, t4, t6).
    assert data["occupancy"] == 50
    assert (data["totalTables"], data["freeTables"]) == (6, 3)
    status = {t["label"]: t["status"] for t in data["tables"]}
    assert status["Mesa 1"] == "free" and status["Mesa 2"] == "occupied"
    assert set(data["tables"][0]) == {"id", "label", "seats", "status"}
    [area] = data["areas"]
    assert area["name"] == "Salón principal"
    assert area["tables"] == [
        {"tableId": "t4", "x": 3, "z": 3, "width": 1.4, "depth": 0.8, "rotation": 45, "shape": "rectangle"}
    ]
    assert data["updatedAt"]
    assert client.get("/public/restaurants/no-existe/floor").status_code == 404


def test_public_floor_without_layout_still_reports_tables(client):
    data = client.get("/public/restaurants/casa-demo/floor").json()
    assert data["areas"] == []
    assert len(data["tables"]) == 6


def test_public_floor_marks_blocked_tables_unavailable(client, headers):
    block = {"expectedRevision": 0, "availability": "blocked", "reason": "Mantenimiento"}
    assert (
        client.patch(
            "/api/restaurants/demo/floor-tables/t1/control", headers=headers(), json=block
        ).status_code
        == 200
    )
    data = client.get("/public/restaurants/casa-demo/floor").json()
    assert {t["id"]: t["status"] for t in data["tables"]}["t1"] == "unavailable"
    assert data["freeTables"] == 2
