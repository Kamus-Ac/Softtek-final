from datetime import date, time
from typing import Annotated, Any, Literal
from urllib.parse import urlparse
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.alias_generators import to_camel

Name = Annotated[str, Field(min_length=1, max_length=200)]
Email = Annotated[str, Field(pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$", max_length=254)]
Coordinate = Annotated[float, Field(ge=0, le=1)]
# Foto: vacío la quita; https://… o /ruta/en/la/web-publica.webp la pone.
ImageUrl = Annotated[str, Field(max_length=500, pattern=r"^(|https://\S+|/[^/\s]\S*)$")]
Role = Literal["platform_admin", "owner", "gerente", "mesero", "cocina", "customer"]


class Input(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel, populate_by_name=True, str_strip_whitespace=True, allow_inf_nan=False
    )


class Login(Input):
    email: Email
    password: str = Field(min_length=1, max_length=256)


class Register(Login):
    name: Name
    password: str = Field(min_length=8, max_length=256)


class UserCreate(Register):
    role: Role


class Profile(Input):
    name: Name | None = None
    slug: str | None = Field(default=None, pattern=r"^[a-z0-9-]{3,60}$")
    city: Name | None = None
    cuisine: Name | None = None
    description: str | None = Field(default=None, max_length=2000)
    address: str | None = Field(default=None, max_length=300)
    image_url: ImageUrl | None = None
    opening_time: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    closing_time: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    threshold_seconds: int | None = Field(default=None, ge=15, le=3600)
    active: bool | None = None


class RestaurantCreate(Profile):
    name: Name
    slug: str = Field(pattern=r"^[a-z0-9-]{3,60}$")
    city: Name


class TableInput(Input):
    label: Name
    seats: int = Field(ge=1, le=30)


class ProductInput(Input):
    name: Name
    category: Name = "General"
    description: str = Field(default="", max_length=1000)
    price_cents: int = Field(ge=0, strict=True)
    active: bool = True
    # Sin enviar (None) se conserva la foto actual; "" la quita.
    image_url: ImageUrl | None = None


class OrderLine(Input):
    product_id: str
    quantity: int = Field(ge=1, le=99, strict=True)
    notes: str = Field(default="", max_length=500)
    choices: list[str] = Field(default_factory=list, max_length=160)
    options_revision: int | None = Field(default=None, ge=0, strict=True)
    expected_unit_cents: int | None = Field(default=None, ge=0, strict=True)


class OrderInput(Input):
    table_id: str
    client_request_id: UUID | None = None
    notes: str = Field(default="", max_length=500)
    items: list[OrderLine] = Field(min_length=1, max_length=40)


class Transition(Input):
    status: str


class Slot(Input):
    date: date
    time: time
    guests: int = Field(ge=1, le=30, strict=True)


class Booking(Slot):
    name: Name
    email: Email
    table_id: str | None = None
    consent: bool


class Cancel(Input):
    token: str = ""


class PageInput(Input):
    project_data: dict[str, Any]
    html: str = Field(max_length=500000)
    css: str = Field(max_length=250000)


class ZoneInput(Input):
    table_id: str
    points: list[tuple[Coordinate, Coordinate]] = Field(min_length=3, max_length=20)


class AnalysisInput(Input):
    active: bool


class ObservationInput(Input):
    table_id: str
    action: Literal["arrive", "wait", "attend", "dish"]
    frame_index: int = Field(default=0, ge=0)


class EventInput(Input):
    event_type: Literal["table_unattended", "detection_summary"]
    table_id: str | None = None
    severity: Literal["info", "warning", "critical"] = "info"
    source: str = Field(default="vision-adapter", max_length=100)
    payload: dict[str, Any] = Field(default_factory=dict)


class SourceInput(Input):
    kind: Literal["frames", "file", "camera"] = "frames"
    label: str = Field(default="simulacion.1", max_length=100)
    url: str = Field(default="", max_length=500)

    @field_validator("url")
    @classmethod
    def safe_protocol(cls, value, info):
        if info.data.get("kind") == "camera":
            parsed = urlparse(value)
            if parsed.scheme not in {"http", "https", "rtsp"} or not parsed.hostname:
                raise ValueError("URL de cámara inválida")
        return value
