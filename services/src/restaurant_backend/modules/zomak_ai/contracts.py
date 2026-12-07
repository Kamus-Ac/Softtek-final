import json
import re
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictStr, StringConstraints, model_validator

# PB-05's GrapesJS types and editable properties. A parity test compares the
# packaged catalogue with the editor, without coupling FastAPI to Node at runtime.
WIDGETS = json.loads(Path(__file__).with_name("widget_catalog.json").read_text(encoding="utf-8"))
WIDGET_CLASS = "builder-restaurant-widget"
WIDGET_MARKER = "zomak-widget-v1-"
WIDGET_DECLARATION = "data-zomak-widget"
MAX_WIDGETS = 24
Scope = Literal["page", "component"]
ElementId = Annotated[str, StringConstraints(pattern=r"^[a-zA-Z_][a-zA-Z0-9_-]{0,79}$")]


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Widget(Contract):
    elementId: ElementId
    type: str
    options: dict[str, StrictStr | StrictBool] = Field(max_length=8)

    @model_validator(mode="after")
    def check_options(self):
        spec = WIDGETS.get(self.type)
        if not spec or self.options.keys() != spec["fields"].keys():
            raise ValueError("Tipo u opciones de widget no válidos")
        for key, field in spec["fields"].items():
            value = self.options[key]
            if "options" in field:
                valid = value in field["options"]
            elif isinstance(field["initial"], bool):
                valid = isinstance(value, bool)
            else:
                valid = isinstance(value, str) and len(value) <= (4000 if key == "description" else 200)
                valid = valid and not re.search(r"[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]", value)
            if not valid:
                raise ValueError("Valor de presentación de widget no válido")
        return self


class Component(Contract):
    id: ElementId
    type: str | None = Field(default=None, pattern=r"^[a-zA-Z][a-zA-Z0-9_-]{0,79}$")


class Preferences(Contract):
    device: Literal["desktop", "tablet", "mobile"] = "desktop"
    style: str = Field(default="", max_length=500)


class DesignRequest(Contract):
    scope: Scope
    instruction: str = Field(min_length=1, max_length=3000)
    html: str = Field(max_length=500_000)
    css: str = Field(max_length=250_000)
    component: Component | None = None
    preferences: Preferences = Field(default_factory=Preferences)
    widgets: list[Widget] = Field(default_factory=list, max_length=MAX_WIDGETS)

    @model_validator(mode="after")
    def check_scope(self):
        if (self.scope == "component") != (self.component is not None):
            raise ValueError("El alcance de componente requiere una selección")
        if not self.instruction.strip():
            raise ValueError("La instrucción está vacía")
        return self


class GeneratedProposal(Contract):
    scope: Scope
    html: str = Field(min_length=1, max_length=500_000)
    css: str = Field(max_length=250_000)
    summary: str = Field(min_length=1, max_length=600)


class DesignProposal(GeneratedProposal):
    widgets: list[Widget] = Field(max_length=MAX_WIDGETS)


def _object(properties):
    return {
        "type": "object",
        "properties": properties,
        "required": list(properties),
        "additionalProperties": False,
    }


def proposal_schema(scope: Scope):
    return _object(
        {
            "scope": {"type": "string", "enum": [scope]},
            "html": {"type": "string"},
            "css": {"type": "string"},
            "summary": {"type": "string"},
        }
    )
