from typing import Literal
from uuid import UUID

from pydantic import Field, model_validator

from restaurant_backend.schemas.inputs import Input


class PaymentPart(Input):
    method: Literal["cash", "card", "transfer"]
    amount_cents: int = Field(ge=1, le=2_147_483_647, strict=True)


class PaymentInput(Input):
    client_request_id: UUID
    expected_revision: int = Field(ge=0, strict=True)
    expected_orders_token: str = Field(pattern=r"^[a-f0-9]{64}$")
    reason: str = Field(min_length=1, max_length=500)
    parts: list[PaymentPart] = Field(min_length=1, max_length=3)

    @model_validator(mode="after")
    def valid_parts(self):
        if not self.reason.strip() or len({part.method for part in self.parts}) != len(self.parts):
            raise ValueError("Indica un motivo y un importe por método")
        return self


class RefundInput(Input):
    client_request_id: UUID
    amount_cents: int = Field(ge=1, le=2_147_483_647, strict=True)
    reason: str = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def nonblank(self):
        if not self.reason.strip():
            raise ValueError("Indica el motivo de la devolución")
        return self
