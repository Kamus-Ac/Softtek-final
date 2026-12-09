"""Contrato v1 del módulo Mesas/Plano. No reutiliza coordenadas de cámaras."""

from datetime import datetime
from math import cos, radians, sin
from typing import Literal

from pydantic import Field, model_validator

from restaurant_backend.schemas.inputs import Input, Name


class Placement(Input):
    table_id: str = Field(min_length=1, max_length=36)
    x: float = Field(ge=0, le=100)
    z: float = Field(ge=0, le=100)
    width: float = Field(ge=0.3, le=10)
    depth: float = Field(ge=0.3, le=10)
    rotation: float = Field(ge=0, lt=360)
    shape: Literal["rectangle", "round"]

    @model_validator(mode="after")
    def round_is_circular(self):
        if self.shape == "round" and abs(self.width - self.depth) > 0.001:
            raise ValueError("Una mesa redonda requiere ancho y fondo iguales")
        return self


class Area(Input):
    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,36}$")
    name: Name
    width: float = Field(ge=2, le=100)
    depth: float = Field(ge=2, le=100)
    tables: list[Placement] = Field(default_factory=list, max_length=200)

    @model_validator(mode="after")
    def placements_fit(self):
        for table in self.tables:
            angle = radians(table.rotation)
            half_x = (abs(cos(angle)) * table.width + abs(sin(angle)) * table.depth) / 2
            half_z = (abs(sin(angle)) * table.width + abs(cos(angle)) * table.depth) / 2
            if not (half_x <= table.x <= self.width - half_x and half_z <= table.z <= self.depth - half_z):
                raise ValueError("La mesa rotada debe quedar dentro del área")
        return self


class LayoutInput(Input):
    schema_version: Literal[1]
    expected_revision: int = Field(ge=0)
    units: Literal["m"] = "m"
    areas: list[Area] = Field(max_length=8)

    @model_validator(mode="after")
    def unique_identifiers(self):
        area_ids = [area.id for area in self.areas]
        table_ids = [table.table_id for area in self.areas for table in area.tables]
        if len(area_ids) != len(set(area_ids)) or len(table_ids) != len(set(table_ids)):
            raise ValueError("No repetir áreas ni colocar una mesa más de una vez")
        if len(table_ids) > 200:
            raise ValueError("El plano admite como máximo 200 mesas")
        return self


class GuestInput(Input):
    guest_count: int | None = Field(ge=0, le=30)


class MealInput(Input):
    expected_revision: int = Field(ge=0)
    phase: Literal["unknown", "dining", "finishing"]


class PlaceState(Input):
    place: int = Field(ge=1, le=30)
    state: Literal["waiting", "eating", "finished", "dirty", "clear"]


class PlacesInput(Input):
    expected_revision: int = Field(ge=0)
    places: list[PlaceState] = Field(max_length=30)

    @model_validator(mode="after")
    def unique_places(self):
        if len({row.place for row in self.places}) != len(self.places):
            raise ValueError("No repetir un lugar")
        return self


class PlacesResponse(Input):
    revision: int
    updated_at: datetime
    source: Literal["manual"] = "manual"
    places: list[PlaceState]


class MealResponse(Input):
    phase: Literal["unknown", "dining", "finishing"]
    revision: int
    updated_at: datetime


class ServiceOrderResponse(Input):
    id: str
    revision: int = Field(default=0, ge=0)
    item: str
    status: str
    created_at: datetime
    updated_at: datetime
    ready_preparations: int | None = Field(default=None, ge=0)
    served_preparations: int | None = Field(default=None, ge=0)


class LayoutResponse(Input):
    schema_version: Literal[1]
    revision: int = Field(ge=0)
    units: Literal["m"]
    areas: list[Area]
    updated_at: datetime | None


class ControlInput(Input):
    expected_revision: int = Field(ge=0)
    availability: Literal["ready", "cleaning", "blocked"] | None = None
    reason: str | None = Field(default=None, max_length=500)
    assigned_waiter_id: str | None = Field(default=None, max_length=36)


class ActiveVisitResponse(Input):
    id: str
    opened_at: datetime
    first_service_at: datetime | None
    guest_count: int | None
    guest_source: Literal["manual", "reservation"] | None
    guest_updated_at: datetime | None
    meal: MealResponse | None = None
    visual: PlacesResponse | None = None


class UpcomingReservationResponse(Input):
    id: str
    name: str
    guests: int
    starts_at: datetime
    ends_at: datetime


class FloorTableResponse(Input):
    id: str
    label: str
    seats: int
    status: str
    occupied_at: datetime | None
    last_service_at: datetime | None
    availability: Literal["ready", "cleaning", "blocked"]
    reason: str
    assigned_waiter_id: str | None
    assigned_waiter_name: str | None
    control_revision: int
    active_orders: int
    active_visit: ActiveVisitResponse | None
    service_orders: list[ServiceOrderResponse]
    upcoming_reservation: UpcomingReservationResponse | None = None


class FloorStateResponse(Input):
    schema_version: Literal[1]
    server_now: datetime
    tables: list[FloorTableResponse]
