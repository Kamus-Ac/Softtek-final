from pydantic import Field

from restaurant_backend.schemas.inputs import Input


class AvailableTable(Input):
    id: str
    label: str
    seats: int = Field(ge=1, le=30)
