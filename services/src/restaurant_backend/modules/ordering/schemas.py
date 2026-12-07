from datetime import datetime
from typing import Literal

from pydantic import Field, model_validator

from restaurant_backend.schemas.inputs import Input

Identifier = str


class Choice(Input):
    id: Identifier = Field(pattern=r"^[a-z0-9-]{1,40}$")
    name: str = Field(min_length=1, max_length=80)
    price_delta_cents: int = Field(default=0, ge=0, le=10_000_000, strict=True)
    active: bool = True


class OptionGroup(Input):
    id: Identifier = Field(pattern=r"^[a-z0-9-]{1,40}$")
    name: str = Field(min_length=1, max_length=80)
    kind: Literal["variant", "extra"]
    min_selections: int = Field(default=0, ge=0, le=20, strict=True)
    max_selections: int = Field(default=1, ge=1, le=20, strict=True)
    choices: list[Choice] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def limits(self):
        if not self.min_selections <= self.max_selections <= len(self.choices):
            raise ValueError("Límites de selección incompatibles con las opciones")
        if self.kind == "variant" and self.max_selections != 1:
            raise ValueError("Una variante permite una sola selección")
        return self


class OptionsDocument(Input):
    groups: list[OptionGroup] = Field(default_factory=list, max_length=8)

    @model_validator(mode="after")
    def identifiers(self):
        groups = [group.id for group in self.groups]
        choices = [choice.id for group in self.groups for choice in group.choices]
        if len(groups) != len(set(groups)) or len(choices) != len(set(choices)):
            raise ValueError("IDs de grupos/opciones repetidos dentro del producto")
        return self


class OptionsInput(OptionsDocument):
    expected_revision: int = Field(ge=0, strict=True)


class OrderTransition(Input):
    status: str
    expected_revision: int | None = Field(default=None, ge=0, strict=True)
    reason: str = Field(default="", max_length=500)


class OrderEventResponse(Input):
    revision: int = Field(ge=1)
    from_status: str | None
    to_status: str
    actor_id: str | None
    actor_name: str
    source: str
    reason: str
    occurred_at: datetime


class HistoryResponse(Input):
    revision: int = Field(ge=0)
    events: list[OrderEventResponse]
    has_legacy_gap: bool


class RequestReceiptResponse(Input):
    order_id: str
    status: str
    revision: int = Field(ge=0)
