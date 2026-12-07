from typing import Annotated

from pydantic import Field, field_validator

from restaurant_backend.schemas.inputs import Input


class ProfileDocument(Input):
    allergens: list[Annotated[str, Field(min_length=1, max_length=80)]] | None = Field(
        default=None, max_length=20
    )
    station_label: str | None = Field(default=None, max_length=60)
    estimated_minutes: int | None = Field(default=None, ge=1, le=240, strict=True)

    @field_validator("allergens")
    @classmethod
    def declared(cls, value):
        if value is None:
            return None
        cleaned = [entry.strip() for entry in value]
        if any(not entry for entry in cleaned) or len({entry.casefold() for entry in cleaned}) != len(
            cleaned
        ):
            raise ValueError("No repitas alérgenos ni envíes nombres vacíos")
        return cleaned

    @field_validator("station_label")
    @classmethod
    def station(cls, value):
        return value.strip() or None if value is not None else None


class ProfileInput(ProfileDocument):
    expected_revision: int = Field(ge=0, strict=True)


class ProfileResponse(ProfileDocument):
    revision: int = Field(ge=0)


class KitchenSnapshot(ProfileDocument):
    profile_revision: int = Field(ge=0)
