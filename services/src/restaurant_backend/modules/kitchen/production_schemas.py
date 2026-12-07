from datetime import datetime
from typing import Literal

from pydantic import Field, field_validator, model_validator

from restaurant_backend.schemas.inputs import Input


class ProductionAction(Input):
    expected_revision: int = Field(ge=0, strict=True)
    component_id: str = Field(default="base", pattern=r"^[a-z0-9-]{1,50}$")
    action: Literal["prepare", "ready", "serve", "station", "recover"]
    from_status: Literal["preparing", "ready", "served"] | None = None
    quantity: int = Field(default=1, ge=1, le=99, strict=True)
    station_label: str | None = Field(default=None, max_length=60)
    reason: str = Field(default="", max_length=500)

    @field_validator("station_label")
    @classmethod
    def station(cls, value):
        return value.strip() or None if value is not None else None

    @model_validator(mode="after")
    def intent(self):
        if self.action == "recover":
            if self.from_status is None or not self.reason.strip():
                raise ValueError("La corrección requiere estado de origen y motivo")
        elif self.from_status is not None:
            raise ValueError("El estado de origen solo se usa al corregir")
        if self.action == "station" and (not self.reason.strip() or self.quantity != 1):
            raise ValueError("El cambio de estación requiere motivo y no mueve cantidades")
        if self.action != "station" and self.station_label is not None:
            raise ValueError("La estación solo se modifica con su acción explícita")
        return self


class ProductionLine(Input):
    item_id: str
    component_id: str
    component_name: str
    component_kind: Literal["dish", "extra"]
    quantity: int = Field(ge=1)
    pending: int = Field(ge=0)
    preparing: int = Field(ge=0)
    ready: int = Field(ge=0)
    served: int = Field(ge=0)
    station_label: str | None
    started_at: datetime | None
    ready_at: datetime | None = None
    served_at: datetime | None = None


class ProductionSummary(Input):
    lines: list[ProductionLine]
    tracked: bool
    has_legacy_options: bool
    sold_quantity: int = Field(ge=1)
    quantity: int = Field(ge=1)
    pending: int = Field(ge=0)
    preparing: int = Field(ge=0)
    ready: int = Field(ge=0)
    served: int = Field(ge=0)
    started_at: datetime | None


class ProductionEvent(Input):
    id: str
    item_id: str
    component_id: str
    order_revision: int = Field(ge=1)
    actor_id: str
    actor_name: str
    action: str
    quantity: int = Field(ge=0)
    reason: str
    occurred_at: datetime
    before: ProductionLine
    after: ProductionLine


class ClockResponse(Input):
    server_now: datetime
