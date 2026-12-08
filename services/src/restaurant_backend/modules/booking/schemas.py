from typing import Literal

from pydantic import Field

from restaurant_backend.schemas.inputs import Input, Slot


class AvailableTable(Input):
    id: str
    label: str
    seats: int = Field(ge=1, le=30)


class ReservationTransition(Input):
    status: Literal["arrived", "cancelled"]
    expected_version: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")


class ReservationSchedule(Slot):
    table_id: str = Field(min_length=1, max_length=36)
    expected_version: str = Field(pattern=r"^[a-f0-9]{64}$")
