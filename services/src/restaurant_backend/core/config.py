from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICES_ROOT = Path(__file__).resolve().parents[3]
REPOSITORY_ROOT = SERVICES_ROOT.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=SERVICES_ROOT / ".env", extra="ignore")
    database_url: str = Field(
        default_factory=lambda: "sqlite:///" + (SERVICES_ROOT / "data/beta.sqlite").as_posix()
    )
    public_origin: str = "http://127.0.0.1:5175"
    cors_origins: list[str] = [
        "http://127.0.0.1:5174",
        "http://localhost:5174",
        "http://127.0.0.1:5175",
        "http://localhost:5175",
    ]
    frames_directory: Path = REPOSITORY_ROOT / "simulacion.1/simulacion"
    session_hours: int = Field(default=12, ge=1, le=72)
    environment: str = "development"
    initialize_test_database: bool = False
