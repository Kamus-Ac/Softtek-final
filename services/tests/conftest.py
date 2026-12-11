import pytest
from fastapi.testclient import TestClient

from restaurant_backend.api.main import create_app
from restaurant_backend.core.config import Settings


@pytest.fixture
def client(tmp_path):
    settings = Settings(
        _env_file=None,
        database_url="sqlite:///" + (tmp_path / "test.sqlite").as_posix(),
        environment="test",
        initialize_test_database=True,
        gemini_api_key=None,
        uploads_directory=tmp_path / "uploads",
    )
    app = create_app(settings)
    with TestClient(app) as client:
        yield client


@pytest.fixture
def headers(client):
    def login(address="admin@demo.local"):
        response = client.post("/api/auth/login", json={"email": address, "password": "demo1234"})
        assert response.status_code == 200, response.text
        return {"Authorization": "Bearer " + response.json()["accessToken"]}

    return login
