from pathlib import Path
from typing import Literal, Self

from pydantic import AnyHttpUrl, Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError

SERVICES_ROOT = Path(__file__).resolve().parents[3]
REPOSITORY_ROOT = SERVICES_ROOT.parent


def is_origin(value: str) -> bool:
    try:
        url = AnyHttpUrl(value)
        return "*" not in value and url.username is None and url.password is None and str(url) == value + "/"
    except ValueError:
        return False


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=SERVICES_ROOT / ".env", extra="ignore", hide_input_in_errors=True
    )
    database_url: str = Field(
        default_factory=lambda: "sqlite:///" + (SERVICES_ROOT / "data/beta.sqlite").as_posix(),
        repr=False,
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
    environment: Literal["development", "test", "production"] = "development"
    initialize_test_database: bool = False
    gemini_api_key: SecretStr | None = None
    gemini_model: str = Field(default="gemini-3.5-flash-lite", pattern=r"^[a-zA-Z0-9_.-]{1,100}$")
    gemini_fallback_model: str = Field(default="gemini-3.1-flash-lite", pattern=r"^[a-zA-Z0-9_.-]{0,100}$")
    gemini_timeout_seconds: float = Field(default=120, gt=0, le=300)
    gemini_attempt_timeout_seconds: float = Field(default=50, gt=0, le=300)
    gemini_max_retries: int = Field(default=1, ge=0, le=2)
    gemini_max_output_tokens: int = Field(default=8192, ge=256, le=65536)
    zomak_ai_max_input_chars: int = Field(default=120_000, ge=1000, le=500_000)
    zomak_ai_max_output_chars: int = Field(default=80_000, ge=1000, le=250_000)
    zomak_ai_requests_per_window: int = Field(default=5, ge=1, le=60)
    zomak_ai_rate_window_seconds: int = Field(default=60, ge=1, le=3600)
    zomak_ai_max_concurrent: int = Field(default=3, ge=1, le=20)

    @model_validator(mode="after")
    def validate_environment(self) -> Self:
        if self.initialize_test_database and self.environment != "test":
            raise ValueError("INITIALIZE_TEST_DATABASE solo se permite con ENVIRONMENT=test")
        if self.environment != "production":
            return self

        if "database_url" not in self.model_fields_set:
            raise ValueError("DATABASE_URL es obligatorio en producción")
        error = "DATABASE_URL debe indicar PostgreSQL con host y nombre de base de datos"
        try:
            url = make_url(self.database_url)
        except (ArgumentError, ValueError):
            raise ValueError(error) from None
        if url.drivername not in {"postgres", "postgresql", "postgresql+psycopg"} or not (
            url.host and url.database
        ):
            raise ValueError(error)

        if (
            "cors_origins" not in self.model_fields_set
            or not self.cors_origins
            or not all(is_origin(origin) for origin in self.cors_origins)
        ):
            raise ValueError("CORS_ORIGINS debe ser una lista explícita de orígenes HTTP(S) sin rutas")
        if "public_origin" not in self.model_fields_set or not is_origin(self.public_origin):
            raise ValueError("PUBLIC_ORIGIN debe ser un origen HTTP(S) explícito sin rutas")
        return self
