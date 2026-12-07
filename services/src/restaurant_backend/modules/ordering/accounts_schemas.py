from pydantic import Field, model_validator

from restaurant_backend.schemas.inputs import Input


class AccountLine(Input):
    item_id: str
    quantity: int = Field(ge=1, le=99, strict=True)


class Account(Input):
    id: str = Field(pattern=r"^[a-zA-Z0-9-]{1,40}$")
    label: str = Field(min_length=1, max_length=80)
    lines: list[AccountLine] = Field(default_factory=list, max_length=2000)

    @model_validator(mode="after")
    def unique_lines(self):
        ids = [line.item_id for line in self.lines]
        if len(ids) != len(set(ids)):
            raise ValueError("Una cuenta no puede repetir una línea")
        return self


class AccountsInput(Input):
    expected_revision: int = Field(ge=0, strict=True)
    expected_orders_token: str = Field(pattern=r"^[a-f0-9]{64}$")
    reason: str = Field(min_length=1, max_length=500)
    accounts: list[Account] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def unique_accounts(self):
        ids = [account.id for account in self.accounts]
        if len(ids) != len(set(ids)):
            raise ValueError("IDs de cuentas repetidos")
        if not self.reason.strip() or any(not account.label.strip() for account in self.accounts):
            raise ValueError("Indica nombres de cuenta y motivo")
        return self


class TransferInput(Input):
    expected_revision: int = Field(ge=0, strict=True)
    destination_table_id: str
    reason: str = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def nonblank_reason(self):
        if not self.reason.strip():
            raise ValueError("Indica el motivo del traslado")
        return self
