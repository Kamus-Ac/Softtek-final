BASE = "/api/restaurants/demo"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
WEBP = b"RIFF\x00\x00\x00\x00WEBPVP8 " + b"\x00" * 64


def upload(client, headers, data, content_type="image/png"):
    return client.post(BASE + "/images", headers={**headers, "Content-Type": content_type}, content=data)


def test_uploaded_photo_becomes_cover_and_dish_image(client, headers):
    manager = headers()
    response = upload(client, manager, PNG)
    assert response.status_code == 201, response.text
    url = response.json()["url"]
    assert url.startswith("/media/demo/") and url.endswith(".png")

    served = client.get(url)
    assert served.status_code == 200
    assert served.content == PNG
    assert served.headers["content-type"] == "image/png"
    assert "immutable" in served.headers["cache-control"]

    # La ruta pasa la validación de imageUrl tal como una ruta pegada a mano.
    assert client.patch(BASE, headers=manager, json={"imageUrl": url}).json()["imageUrl"] == url
    dish = upload(client, manager, WEBP, "image/webp").json()["url"]
    product = client.patch(
        BASE + "/products/p1",
        headers=manager,
        json={"name": "Tacos", "priceCents": 9000, "imageUrl": dish},
    )
    assert product.status_code == 200, product.text
    assert product.json()["imageUrl"] == dish


def test_upload_rejects_non_images_large_files_and_other_roles(client, headers):
    manager = headers()
    assert upload(client, manager, b"<svg></svg>", "image/svg+xml").status_code == 415
    assert upload(client, manager, b"").status_code == 413
    too_big = b"\xff\xd8\xff" + b"\x00" * 1_900_000
    assert upload(client, manager, too_big, "image/jpeg").status_code == 413
    assert upload(client, headers("mesero@demo.local"), PNG).status_code == 403
    assert client.post(BASE + "/images", content=PNG).status_code == 401


def test_media_paths_cannot_escape_the_upload_folder(client):
    assert client.get("/media/demo/..%2F..%2Fsecret.png").status_code == 404
    assert client.get("/media/demo/" + "0" * 32 + ".png").status_code == 404
    assert client.get("/media/demo/foto.svg").status_code == 404
