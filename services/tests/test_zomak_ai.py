import asyncio
import json
import logging
from concurrent.futures import ThreadPoolExecutor
from threading import Event

import httpx
import pytest
from pydantic import SecretStr, ValidationError

from restaurant_backend.core.config import Settings
from restaurant_backend.database.provisioning import seed_public_demo
from restaurant_backend.modules.zomak_ai import service
from restaurant_backend.modules.zomak_ai.contracts import DesignProposal, proposal_schema
from restaurant_backend.modules.zomak_ai.provider import Completion, GeminiProvider, ProviderError, Usage
from restaurant_backend.modules.zomak_ai.service import ZomakAI

BASE = "/api/restaurants/demo/page"
ENDPOINT = BASE + "/ai/proposals"
PAGE = {
    "scope": "page",
    "instruction": "Mejora la jerarquía visual",
    "html": '<main id="page"><section id="cover"><h1>Cambios no guardados</h1></section></main>',
    "css": "#cover { display: grid; gap: 18px; }",
}
DEFAULT = {
    "scope": "page",
    "html": '<main id="page"><section id="cover"><h1>Cocina de temporada</h1></section></main>',
    "css": "#cover { padding: clamp(1rem, 3vw, 3rem); }",
    "summary": "Portada con jerarquía más clara.",
}


def test_widget_count_limit_is_enforced_locally():
    # Preserve 6bb09c2's fix. Gemini no longer decodes the widget list at all.
    assert set(proposal_schema("page")["properties"]) == {"scope", "html", "css", "summary"}
    widgets = [
        {
            "elementId": f"menu_{index}",
            "type": "restaurant-menu",
            "options": {"menuTitle": "Carta", "menuLayout": "grid", "showDescriptions": True},
        }
        for index in range(25)
    ]
    assert len(DesignProposal.model_validate({**DEFAULT, "widgets": widgets[:24]}).widgets) == 24
    with pytest.raises(ValidationError) as error:
        DesignProposal.model_validate({**DEFAULT, "widgets": widgets})
    assert error.value.errors()[0]["type"] == "too_long"


class FakeProvider:
    def __init__(self, *responses):
        self.responses = iter(responses)
        self.calls = []

    async def generate(self, **options):
        self.calls.append(options)
        result = next(self.responses)
        if isinstance(result, Exception):
            raise result
        if callable(result):
            return await result(**options)
        return Completion(result if isinstance(result, str) else json.dumps(result), Usage(40, 60, 100))


def install(client, *responses, **settings):
    provider = FakeProvider(*responses)
    config = client.app.state.settings.model_copy(
        update={
            "zomak_ai_enabled": True,
            "gemini_api_key": SecretStr("fixture-provider-key"),
            "gemini_max_retries": 0,
            **settings,
        }
    )
    client.app.state.zomak_ai = ZomakAI(config, provider)
    return provider


def attempt_logs(caplog):
    return [
        json.loads(message.removeprefix("zomak_ai "))
        for message in caplog.messages
        if message.startswith("zomak_ai ")
    ]


@pytest.mark.parametrize(
    ("enabled", "key", "code"),
    [(True, None, "ai_unconfigured"), (False, SecretStr("fixture-provider-key"), "ai_disabled")],
)
def test_ai_optional_preserves_health_and_manual_editor(client, headers, enabled, key, code):
    fake = install(client, zomak_ai_enabled=enabled, gemini_api_key=key)
    auth = headers()
    assert client.get("/health").status_code == 200
    assert client.get("/ready").status_code == 200
    response = client.post(ENDPOINT, headers=auth, json=PAGE)
    assert response.status_code == 503 and response.json()["code"] == code
    assert not fake.calls and not client.app.state.zomak_ai.attempts
    draft = {"html": "<h1>Cambio manual</h1>", "css": "", "projectData": {"pages": []}}
    assert client.put(BASE, headers=auth, json=draft).status_code == 200
    assert client.post(BASE + "/publish", headers=auth).status_code == 200
    assert client.get("/public/restaurants/casa-demo/page").json()["html"] == draft["html"]


def test_validates_settings_and_caps_previous_timeout():
    settings = Settings(
        _env_file=None, zomak_ai_enabled=False, gemini_timeout_seconds=120, gemini_max_retries=2
    )
    assert settings.gemini_timeout_seconds == 60
    assert settings.gemini_max_retries == 1
    for kwargs in (
        {"gemini_model": "unverified-model"},
        {"gemini_fallback_model": "unverified-model"},
        {"gemini_max_retries": 3},
        {"gemini_timeout_seconds": 0},
        {"zomak_ai_global_requests_per_minute": 0},
        {"zomak_ai_global_requests_per_day": -1},
        {"zomak_ai_max_concurrent": 0},
        {"zomak_ai_enabled": "sometimes"},
    ):
        with pytest.raises(ValidationError):
            Settings(_env_file=None, **kwargs)


def restaurant_for_testing(client, platform):
    response = client.post(
        "/api/restaurants",
        headers=platform,
        json={"name": "Cocina Sur AI", "slug": "cocina-sur-ai", "city": "Mérida"},
    )
    assert response.status_code == 201
    return f"/api/restaurants/{response.json()['id']}"


def test_authorization_and_restaurant_isolation(client, headers):
    provider = install(client, DEFAULT, DEFAULT, DEFAULT, gemini_max_retries=1)
    platform = headers("plataforma@demo.local")
    other = restaurant_for_testing(client, platform)
    owner_data = {"name": "Propietario AI", "email": "owner@example.test", "password": "fixture-password"}
    assert (
        client.post(
            "/api/restaurants/demo/users",
            headers=platform,
            json={**owner_data, "role": "owner"},
        ).status_code
        == 201
    )
    login = client.post("/api/auth/login", json=owner_data)
    assert login.status_code == 200
    owner = {"Authorization": "Bearer " + login.json()["accessToken"]}
    other_endpoint = other + "/page/ai/proposals"
    assert client.post(ENDPOINT, json=PAGE).status_code == 401
    for email in ("mesero@demo.local", "cliente@demo.local", "cocina@demo.local"):
        assert client.post(ENDPOINT, headers=headers(email), json=PAGE).status_code == 403
    manager = headers()
    for local in (manager, owner):
        assert client.post(other_endpoint, headers=local, json=PAGE).status_code == 403
    assert provider.calls == []
    response = client.post(other_endpoint, headers=platform, json=PAGE)
    assert response.status_code == 200, response.text
    sent = json.loads(provider.calls[0]["context"])
    assert sent["restaurant"]["name"] == "Cocina Sur AI"
    assert sent["restaurant"]["city"] == "Mérida"
    assert "Casa Demo" not in provider.calls[0]["context"]
    for local in (manager, owner):
        assert client.post(ENDPOINT, headers=local, json=PAGE).status_code == 200
    assert len(provider.calls) == 3


def test_uses_unsaved_layout_and_catalogue_without_sending_private_copy(client, headers, caplog):
    auth = headers()
    before = client.get(BASE, headers=auth).json()
    history = client.get(BASE + "/history", headers=auth).json()
    widget_html = '<section id="menu_nuevo" data-zomak-widget="restaurant-menu"></section>'
    widget = {
        "elementId": "menu_nuevo",
        "type": "restaurant-menu",
        "options": {"menuTitle": "Menú", "menuLayout": "list", "showDescriptions": True},
    }

    async def generate(**options):
        return Completion(
            json.dumps(
                {
                    **DEFAULT,
                    "html": DEFAULT["html"].replace("</main>", widget_html + "</main>"),
                }
            ),
            Usage(40, 60, 100),
        )

    model = install(client, generate)
    request = {
        **PAGE,
        "html": PAGE["html"].replace(
            "</section>", '<p>Cliente particular &amp; ticket 134</p><img src="/photo?key=privado"></section>'
        ),
        "css": PAGE["css"] + '/* nota privada */ .logo { background: url("/privado?llave=x"); }',
        "preferences": {"device": "mobile", "style": "Editorial cálido"},
    }
    with caplog.at_level(logging.INFO, logger="uvicorn.error.zomak_ai"):
        response = client.post(ENDPOINT, headers=auth, json=request)
    assert response.status_code == 200, response.text
    assert response.json()["widgets"] == [widget]
    assert '<section id="menu_nuevo" class="builder-restaurant-widget"></section>' in response.json()["html"]
    assert "data-zomak-widget" not in response.json()["html"]
    sent = json.loads(model.calls[0]["context"])
    assert sent["restaurant"]["name"] == "Casa Demo"
    assert sent["preferences"]["device"] == "mobile"
    assert sent["instruction"] == PAGE["instruction"]
    assert '<section id="cover">' in sent["currentHtml"]
    assert "ZOMAK_COPY_" in sent["currentHtml"]
    assert "gap: 18px" in sent["currentCss"]
    assert sent["widgetCatalog"]["restaurant-menu"] == "Menú dinámico"
    for private in (
        "Cliente particular",
        "ticket 134",
        "llave=x",
        "nota privada",
        "admin@demo.local",
        "privado",
        "fixture-provider-key",
        auth["Authorization"].removeprefix("Bearer "),
        PAGE["instruction"],
        DEFAULT["summary"],
    ):
        assert private not in caplog.text
    for private in ("Cliente particular", "ticket 134", "llave=x", "nota privada", "admin@demo.local"):
        assert private not in model.calls[0]["context"]
    assert "fixture-provider-key" not in model.calls[0]["context"]
    assert auth["Authorization"].removeprefix("Bearer ") not in model.calls[0]["context"]
    assert set(sent["restaurant"]) == {"name", "city", "cuisine"}
    [entry] = attempt_logs(caplog)
    assert entry["input_tokens"] == 40 and entry["output_tokens"] == 60 and entry["duration_ms"] >= 0
    assert client.get(BASE, headers=auth).json() == before
    assert client.get(BASE + "/history", headers=auth).json() == history


def test_component_returns_only_selected_root_and_scoped_css(client, headers):
    proposal = {
        **DEFAULT,
        "scope": "component",
        "html": '<section id="cover"><h1>ZOMAK_COPY_1_END</h1></section>',
        "css": "#cover { display: grid; } @media (width <= 600px) { #cover h1 { font-size: 2rem; } }",
    }
    fake = install(client, proposal)
    response = client.post(
        ENDPOINT,
        headers=headers(),
        json={**PAGE, "scope": "component", "component": {"id": "cover", "type": "default"}},
    )
    assert response.status_code == 200, response.text
    assert response.json()["html"] == '<section id="cover"><h1>Cambios no guardados</h1></section>'
    assert json.loads(fake.calls[0]["context"])["selectedComponent"] == {
        "id": "cover",
        "tag": "section",
        "type": "default",
    }


@pytest.mark.parametrize(
    "patch",
    [
        {"html": "<section>Otra sección</section>"},
        {"html": '<section id="cover"></section><section>Hermano</section>'},
        {"html": '<section id="cover"><p id="outside">Choque</p></section>'},
        {"html": '<section id="cover" onclick="alert(1)"></section>'},
        {"html": '<section id="cover"><script>alert(1)</script></section>'},
        {"html": '<section id="cover"><p>Precio: $199</p></section>'},
        {"html": '<section id="cover"><a href="https://other.example">Externo</a></section>'},
        {"html": '<section id="cover"><a href="javascript:void(0)">Inválido</a></section>'},
        {"css": "#cover { color: black; } h1 { color: red; }"},
        {"css": "#cover ~ p { color: red; }"},
        {"css": "#cover { background: url(https://other.example); }"},
        {"css": "@import 'a.css';"},
        {"scope": "page"},
        {"widgets": [{"elementId": "unknown", "type": "restaurant-menu", "options": {}}]},
    ],
)
def test_rejects_invalid_output(client, headers, patch):
    proposal = {
        **DEFAULT,
        "scope": "component",
        "html": '<section id="cover"><h1>Portada</h1></section>',
        **patch,
    }
    fake = install(client, proposal)
    response = client.post(
        ENDPOINT,
        headers=headers(),
        json={
            **PAGE,
            "html": PAGE["html"] + '<p id="outside">Otro componente</p>',
            "scope": "component",
            "component": {"id": "cover"},
        },
    )
    assert response.status_code == 502, response.text
    assert response.json()["code"] == "ai_invalid_proposal"
    assert len(fake.calls) == 1


def test_repairs_redesign_with_existing_id_used_on_different_tag(client, headers, caplog):
    wrong_tag = {
        **DEFAULT,
        "html": DEFAULT["html"]
        .replace('<section id="cover">', '<header id="cover">')
        .replace("</section>", "</header>"),
    }
    fake = install(client, wrong_tag, DEFAULT, gemini_max_retries=1)

    with caplog.at_level(logging.INFO, logger="uvicorn.error.zomak_ai"):
        response = client.post(
            ENDPOINT, headers=headers(), json={**PAGE, "instruction": "Haz una página elegante"}
        )

    assert response.status_code == 200
    assert response.json()["html"] == DEFAULT["html"]
    assert [call["model"] for call in fake.calls] == ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]
    assert len(client.app.state.zomak_ai.attempts) == 2
    assert fake.calls[1]["context"] == fake.calls[0]["context"]
    assert wrong_tag["html"] not in fake.calls[1]["system"]
    first, second = attempt_logs(caplog)
    assert first["request_id"] == second["request_id"] == response.headers["X-Request-ID"]
    assert (first["attempt"], first["stage"], first["reason"], first["finishReason"]) == (
        1,
        "proposal_validation",
        "element_identity",
        "STOP",
    )
    assert (second["attempt"], second["status"]) == (2, "ok")


def test_retains_existing_widgets_and_rejects_unmatched_or_invented_availability(client, headers):
    section = '<section id="booking" class="builder-restaurant-widget"></section>'
    existing = {
        "elementId": "booking",
        "type": "restaurant-reservation",
        "options": {"heading": "Reserva", "description": "", "buttonText": "Reservar", "alignment": "left"},
    }
    new_html = section + '<section data-zomak-widget="restaurant-availability"></section>'
    fake = install(
        client,
        DEFAULT,
        {**DEFAULT, "html": section + '<section class="builder-restaurant-widget"></section>'},
        {**DEFAULT, "html": new_html},
    )
    auth = headers()
    request = {**PAGE, "html": PAGE["html"] + section}
    assert client.post(ENDPOINT, headers=auth, json=request).status_code == 422
    request["widgets"] = [existing]
    assert client.post(ENDPOINT, headers=auth, json=request).status_code == 502
    assert client.post(ENDPOINT, headers=auth, json=request).status_code == 502
    response = client.post(ENDPOINT, headers=auth, json=request)
    assert response.status_code == 200
    assert response.json()["html"].startswith(section)
    [widget] = response.json()["widgets"]
    assert widget["type"] == "restaurant-availability"
    assert all(widget["options"][field] == "" for field in ("date", "time", "guests"))
    assert json.loads(fake.calls[2]["context"])["currentWidgets"] == [
        {"elementId": "booking", "type": "restaurant-reservation"}
    ]


def test_component_widget_stays_in_scope_and_avoids_existing_ids(client, headers):
    old_widget = '<section class="builder-restaurant-widget" id="zomak-ai-widget-1"></section>'
    request = {
        **PAGE,
        "scope": "component",
        "component": {"id": "cover"},
        "html": PAGE["html"] + old_widget,
        "widgets": [
            {
                "elementId": "zomak-ai-widget-1",
                "type": "restaurant-menu",
                "options": {"menuTitle": "Carta original", "menuLayout": "grid", "showDescriptions": False},
            }
        ],
    }
    proposal = {
        **DEFAULT,
        "scope": "component",
        "html": '<section id="cover"><section class="booking" data-zomak-widget="restaurant-reservation"></section></section>',
        "css": "@media (width < 40rem) { #cover .booking { padding: 1rem; } }",
    }
    auth = headers()
    before = client.get(BASE, headers=auth).json()
    fake = install(client, proposal)
    response = client.post(ENDPOINT, headers=auth, json=request)
    assert response.status_code == 200
    result = response.json()
    assert result["html"] == (
        '<section id="cover"><section class="booking builder-restaurant-widget" '
        'id="zomak-ai-widget-2"></section></section>'
    )
    assert result["widgets"][0]["elementId"] == "zomak-ai-widget-2"
    assert len(fake.calls) == 1
    assert client.get(BASE, headers=auth).json() == before


def test_component_widget_limit_includes_widgets_outside_the_selection(client, headers, caplog):
    widgets = [
        {
            "elementId": f"carta-{i}",
            "type": "restaurant-menu",
            "options": {"menuTitle": "Carta", "menuLayout": "list", "showDescriptions": True},
        }
        for i in range(24)
    ]
    draft = PAGE["html"] + "".join(
        f'<section id="{widget["elementId"]}" class="builder-restaurant-widget"></section>'
        for widget in widgets
    )
    request = {**PAGE, "scope": "component", "component": {"id": "cover"}, "html": draft, "widgets": widgets}
    proposal = {
        **DEFAULT,
        "scope": "component",
        "css": "",
        "html": '<section id="cover"><section data-zomak-widget="restaurant-menu"></section></section>',
    }
    fake = install(client, proposal)
    with caplog.at_level(logging.INFO, logger="uvicorn.error.zomak_ai"):
        response = client.post(ENDPOINT, headers=headers(), json=request)
    assert response.status_code == 502
    assert attempt_logs(caplog)[0]["subreason"] == "widget_limit_exceeded"
    assert len(fake.calls) == 1


@pytest.mark.parametrize(
    ("patch", "subreason"),
    [
        ({"html": '<section data-zomak-widget="otro"></section>'}, "widget_unknown_type"),
        (
            {"html": '<section class="builder-restaurant-widget" id="nuevo"></section>'},
            "widget_missing_declaration",
        ),
        (
            {"html": '<section data-zomak-widget="restaurant-menu" id="cover"></section>'},
            "widget_id_mismatch",
        ),
        (
            {"html": '<section data-zomak-widget="restaurant-menu" id="constructor"></section>'},
            "widget_id_mismatch",
        ),
        (
            {
                "html": '<div id="nuevo"></div><section id="nuevo" data-zomak-widget="restaurant-menu"></section>'
            },
            "widget_duplicate_id",
        ),
        (
            {"html": '<section data-zomak-widget="restaurant-menu"><h2>Carta</h2></section>'},
            "widget_invalid_container",
        ),
        (
            {"html": '<p><section data-zomak-widget="restaurant-menu"></section></p>'},
            "widget_invalid_container",
        ),
        (
            {"html": '<table><div><section data-zomak-widget="restaurant-menu"></section></div></table>'},
            "widget_invalid_container",
        ),
        ({"html": '<section class="zomak-widget-v1-falso"></section>'}, "widget_legacy_marker"),
        ({"widgets": []}, "widget_unexpected_manifest"),
        ({"html": '<section data-zomak-widget="restaurant-menu"></section>' * 25}, "widget_limit_exceeded"),
    ],
)
def test_diagnoses_widget_inconsistencies(client, headers, caplog, patch, subreason):
    fake = install(client, {**DEFAULT, **patch})
    auth = headers()
    before = client.get(BASE, headers=auth).json()
    with caplog.at_level(logging.INFO, logger="uvicorn.error.zomak_ai"):
        response = client.post(ENDPOINT, headers=auth, json=PAGE)
    assert response.status_code == 502 and response.json()["code"] == "ai_invalid_proposal"
    [entry] = attempt_logs(caplog)
    assert (entry["reason"], entry["subreason"]) == ("incompatible_widgets", subreason)
    assert len(fake.calls) == 1
    assert client.get(BASE, headers=auth).json() == before


@pytest.mark.parametrize(
    ("html", "subreason"),
    [
        ("<main><h1>Rediseño sin reserva</h1></main>", "widget_missing_in_html"),
        (
            '<section id="booking" data-zomak-widget="restaurant-menu"></section>',
            "widget_unexpected_addition",
        ),
    ],
)
def test_existing_widget_requires_its_original_slot(client, headers, caplog, html, subreason):
    slot = '<section class="builder-restaurant-widget" id="booking"></section>'
    request = {
        **PAGE,
        "html": PAGE["html"] + slot,
        "widgets": [
            {
                "elementId": "booking",
                "type": "restaurant-reservation",
                "options": {
                    "heading": "Reservas",
                    "description": "",
                    "buttonText": "Reservar",
                    "alignment": "left",
                },
            }
        ],
    }
    fake = install(
        client,
        {**DEFAULT, "html": html},
        {**DEFAULT, "html": '<main class="layout">' + slot + "</main>"},
        gemini_max_retries=1,
    )
    with caplog.at_level(logging.INFO, logger="uvicorn.error.zomak_ai"):
        response = client.post(ENDPOINT, headers=headers(), json=request)
    assert response.status_code == 200
    assert response.json()["widgets"] == []
    assert slot in response.json()["html"]
    assert len(fake.calls) == len(client.app.state.zomak_ai.attempts) == 2
    first, second = attempt_logs(caplog)
    assert first["subreason"] == subreason
    assert second["status"] == "ok"


@pytest.mark.parametrize(
    ("patch", "reason", "subreason"),
    [
        ({"html": "<script>dato-sintetico</script>"}, "unsafe_content", "forbidden_script"),
        ({"html": '<p onclick="demo()">Texto</p>'}, "unsafe_content", "forbidden_event_handler"),
        ({"html": "<iframe></iframe>"}, "unsafe_content", "forbidden_html_tag"),
        ({"html": '<p data-gjs-type="text">Texto</p>'}, "unsafe_content", "forbidden_html_attribute"),
        (
            {"html": '<a href="ftp://example.invalid/menu">Carta</a>'},
            "unsafe_content",
            "forbidden_url_protocol",
        ),
        (
            {"html": '<a href="https://example.invalid/menu">Carta</a>'},
            "unsafe_content",
            "forbidden_external_resource",
        ),
        ({"html": '<a href="/menu-externo">Carta</a>'}, "unsafe_content", "unauthorized_url"),
        ({"css": "@import 'local.css';"}, "unsafe_content", "forbidden_css_construct"),
        ({"css": "p { background: url('/imagen'); }"}, "unsafe_content", "forbidden_external_resource"),
        ({"html": "<aside>Ficha</aside>"}, "invalid_html", "forbidden_html_tag"),
        ({"html": '<p aria-label="Carta">Texto</p>'}, "invalid_html", "forbidden_html_attribute"),
    ],
)
def test_distinguishes_unsafe_content_and_unsupported_markup(
    client, headers, caplog, patch, reason, subreason
):
    fake = install(client, {**DEFAULT, **patch}, DEFAULT, gemini_max_retries=1)
    with caplog.at_level(logging.INFO, logger="uvicorn.error.zomak_ai"):
        response = client.post(ENDPOINT, headers=headers(), json=PAGE)
    assert len(fake.calls) == (1 if reason == "unsafe_content" else 2)
    assert response.status_code == (502 if reason == "unsafe_content" else 200)
    entry = attempt_logs(caplog)[0]
    assert (entry["reason"], entry["subreason"]) == (reason, subreason)
    assert next(iter(patch.values())) not in caplog.text


def test_accepts_local_anchor_existing_asset_and_css_without_external_loads(client, headers):
    asset = "/assets/carta.png"
    request = {
        **PAGE,
        "html": PAGE["html"] + f'<img src="{asset}">',
        "css": PAGE["css"] + ' .foto { background-image: image-set("/assets/a.png" 1x); }',
    }
    proposal = {
        **DEFAULT,
        "html": '<main><a href="#cover">Menú</a><section id="cover"><img src="ZOMAK_LINK_1_END" alt="Carta"></section></main>',
        "css": "#cover { display: grid; background: linear-gradient(#ffe, #fff); } @media (width < 40rem) { #cover { gap: 1rem; } }",
    }
    fake = install(client, proposal, gemini_max_retries=1)
    result = client.post(ENDPOINT, headers=headers(), json=request)
    assert result.status_code == 200
    assert f'src="{asset}"' in result.json()["html"] and 'href="#cover"' in result.json()["html"]
    assert "image-set" not in json.loads(fake.calls[0]["context"])["currentCss"]
    assert len(fake.calls) == 1


@pytest.mark.parametrize("kind", ["unavailable", "quota", "model_unavailable"])
def test_provider_outage_falls_back_to_second_model(client, headers, kind):
    fake = install(client, ProviderError(kind, retry_after=30), DEFAULT, gemini_max_retries=1)
    response = client.post(ENDPOINT, headers=headers(), json=PAGE)
    assert response.status_code == 200
    assert [call["model"] for call in fake.calls] == ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]
    assert "Reformula" not in fake.calls[1]["system"]
    assert len(client.app.state.zomak_ai.attempts) == 2


def test_outage_fallback_repairs_missing_widget_with_explicit_sections(client, headers, caplog):
    section = '<section id="booking" class="builder-restaurant-widget"></section>'
    existing = {
        "elementId": "booking",
        "type": "restaurant-reservation",
        "options": {"heading": "Reserva", "description": "", "buttonText": "Reservar", "alignment": "left"},
    }
    fake = install(
        client,
        ProviderError("unavailable"),
        DEFAULT,
        {**DEFAULT, "html": DEFAULT["html"] + section},
        gemini_max_retries=1,
    )
    request = {**PAGE, "html": PAGE["html"] + section, "widgets": [existing]}
    with caplog.at_level(logging.INFO, logger="uvicorn.error.zomak_ai"):
        response = client.post(ENDPOINT, headers=headers(), json=request)
    assert response.status_code == 200
    assert section in response.json()["html"]
    models = [call["model"] for call in fake.calls]
    assert models == ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.1-flash-lite"]
    assert "Reformula" not in fake.calls[1]["system"]
    assert section in fake.calls[2]["system"]
    logs = attempt_logs(caplog)
    assert [(log["attempt"], log["status"]) for log in logs] == [
        (1, "unavailable"),
        (2, "invalid_proposal"),
        (3, "ok"),
    ]
    assert logs[1]["reason"] == "incompatible_widgets"
    assert len(client.app.state.zomak_ai.attempts) == 3


def test_provider_failure_on_both_models_counts_two_attempts(client, headers):
    fake = install(
        client,
        ProviderError("unavailable"),
        ProviderError("quota", retry_after=30),
        DEFAULT,
        gemini_max_retries=1,
    )
    response = client.post(ENDPOINT, headers=headers(), json=PAGE)
    assert response.status_code == 429 and response.headers["Retry-After"] == "30"
    assert [call["model"] for call in fake.calls] == ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]
    assert len(client.app.state.zomak_ai.attempts) == 2


def test_provider_failure_without_fallback_costs_one_attempt(client, headers):
    fake = install(client, ProviderError("unavailable"), DEFAULT, gemini_fallback_model="")
    assert client.post(ENDPOINT, headers=headers(), json=PAGE).status_code == 503
    assert len(fake.calls) == len(client.app.state.zomak_ai.attempts) == 1


@pytest.mark.parametrize(
    "disabled",
    [
        {"gemini_max_retries": 0},
        {"gemini_fallback_model": ""},
        {"gemini_fallback_model": "gemini-3.5-flash-lite"},
    ],
)
def test_invalid_json_costs_one_attempt_when_repair_disabled(client, headers, disabled):
    fake = install(client, "{", DEFAULT, **({"gemini_max_retries": 1} | disabled))
    assert client.post(ENDPOINT, headers=headers(), json=PAGE).status_code == 502
    assert len(client.app.state.zomak_ai.attempts) == len(fake.calls) == 1


def test_two_invalid_proposals_stop_and_keep_draft(client, headers, caplog):
    fake = install(client, "{", {**DEFAULT, "css": "@layer demo {}"}, DEFAULT, gemini_max_retries=1)
    auth = headers()
    before = client.get(BASE, headers=auth).json()
    with caplog.at_level(logging.INFO, logger="uvicorn.error.zomak_ai"):
        response = client.post(ENDPOINT, headers=auth, json=PAGE)
    assert response.status_code == 502 and response.json()["code"] == "ai_invalid_proposal"
    assert len(client.app.state.zomak_ai.attempts) == len(fake.calls) == 2
    assert [log["reason"] for log in attempt_logs(caplog)] == ["invalid_json", "invalid_css"]
    assert client.get(BASE, headers=auth).json() == before


@pytest.mark.parametrize(
    ("setting", "code"),
    [
        ("zomak_ai_global_requests_per_minute", "ai_global_rate_limit"),
        ("zomak_ai_global_requests_per_day", "ai_daily_limit"),
        ("zomak_ai_requests_per_window", "ai_rate_limit"),
    ],
)
def test_repair_respects_remaining_quota(client, headers, caplog, setting, code):
    fake = install(client, "{", DEFAULT, gemini_max_retries=1, **{setting: 1})
    with caplog.at_level(logging.INFO, logger="uvicorn.error.zomak_ai"):
        response = client.post(ENDPOINT, headers=headers(), json=PAGE)
    assert response.status_code == 429 and response.json()["code"] == code
    assert int(response.headers["Retry-After"]) >= 1
    assert len(client.app.state.zomak_ai.attempts) == len(fake.calls) == 1
    _, skipped = attempt_logs(caplog)
    assert (skipped["attempt"], skipped["status"], skipped["stage"], skipped["reason"]) == (
        2,
        "skipped",
        "budget",
        code,
    )


@pytest.mark.parametrize(
    ("patch", "reason"),
    [
        ({"css": False}, "invalid_schema"),
        ({"summary": "x" * 601}, "length_exceeded"),
        ({"html": "<section><h1>Portada</section>"}, "invalid_html"),
        ({"css": "@layer demo {}"}, "invalid_css"),
        ({"scope": "component"}, "scope_mismatch"),
        ({"html": '<section class="builder-restaurant-widget" id="menu"></section>'}, "incompatible_widgets"),
        ({"html": "<h1>ZOMAK_COPY_240_END</h1>"}, "unknown_marker"),
    ],
)
def test_diagnoses_proposal_validation(client, headers, caplog, patch, reason):
    fake = install(client, {**DEFAULT, **patch})
    with caplog.at_level(logging.INFO, logger="uvicorn.error.zomak_ai"):
        response = client.post(ENDPOINT, headers=headers(), json=PAGE)
    assert response.status_code == 502
    [record] = attempt_logs(caplog)
    assert (record["stage"], record["reason"], record["finishReason"]) == (
        "proposal_validation",
        reason,
        "STOP",
    )
    assert len(fake.calls) == 1


@pytest.mark.parametrize(
    ("patch", "reason"),
    [
        ({"html": "<script>dato-sintetico</script>"}, "unsafe_content"),
        ({"summary": "Contacto privado ejemplo@privado.test"}, "sensitive_data"),
        ({"summary": "fixture-provider-key"}, "sensitive_data"),
        ({"scope": "component", "html": "<p>Contacto ejemplo@privado.test</p>"}, "sensitive_data"),
        ({"widgets": "no-es-lista", "html": "<script>dato-privado</script>"}, "unsafe_content"),
        ({"css": "p { background: url(https://example.invalid/image); }"}, "unsafe_content"),
    ],
)
def test_no_repair_for_unsafe_or_sensitive_proposal(client, headers, caplog, patch, reason):
    fake = install(client, {**DEFAULT, **patch}, DEFAULT, gemini_max_retries=1)
    with caplog.at_level(logging.INFO, logger="uvicorn.error.zomak_ai"):
        response = client.post(ENDPOINT, headers=headers(), json=PAGE)
    assert response.status_code == 502
    assert len(fake.calls) == len(client.app.state.zomak_ai.attempts) == 1
    assert attempt_logs(caplog)[0]["reason"] == reason
    assert next(iter(patch.values())) not in caplog.text


def test_sanitization_failure_is_not_repaired(client, headers, caplog, monkeypatch):
    # The cleaner must preserve the proposed widget and its target ID.
    import restaurant_backend.modules.zomak_ai.markup as markup

    monkeypatch.setattr(markup, "sanitize_page_html", lambda _html: "<h1>Sin widget</h1>")
    proposal = {
        **DEFAULT,
        "html": '<section data-zomak-widget="restaurant-menu"></section>',
    }
    fake = install(client, proposal, DEFAULT, gemini_max_retries=1)
    with caplog.at_level(logging.INFO, logger="uvicorn.error.zomak_ai"):
        assert client.post(ENDPOINT, headers=headers(), json=PAGE).status_code == 502
    assert len(fake.calls) == 1
    assert attempt_logs(caplog)[0]["reason"] == "sanitization_failed"


def test_repair_with_both_public_demo_drafts(client, headers):
    state = client.app.state
    with state.database.sessions.begin() as db:
        assert seed_public_demo(db, state.settings) == 2
    auth = headers("plataforma@demo.local")
    old_slot = '<section class="builder-restaurant-widget" id="reserva"></section>'
    new_slot = '<section data-zomak-widget="restaurant-reservation"></section>'
    page = "<main><h1>ZOMAK_COPY_1_END</h1><p>ZOMAK_COPY_2_END</p>{}</main>"
    inconsistent = {**DEFAULT, "html": page.format(old_slot), "css": "main { display: grid; }"}
    proposal = {**inconsistent, "html": page.format(new_slot)}
    fake = install(client, inconsistent, proposal, inconsistent, proposal, gemini_max_retries=1)
    restaurants = client.get("/api/restaurants", headers=auth).json()
    demos = [restaurant for restaurant in restaurants if restaurant["slug"].startswith("zomak-demo-")]
    assert len(demos) == 2
    for restaurant in demos:
        url = f"/api/restaurants/{restaurant['id']}/page"
        draft = client.get(url, headers=auth).json()
        payload = {
            **PAGE,
            "html": draft["html"],
            "css": draft["css"],
            "instruction": "Crea una página elegante",
        }
        response = client.post(url + "/ai/proposals", headers=auth, json=payload)
        assert response.status_code == 200
        assert restaurant["name"] in response.json()["html"]
        [widget] = response.json()["widgets"]
        assert widget["elementId"] == "zomak-ai-widget-1"
        assert widget["type"] == "restaurant-reservation"
        assert "data-zomak-widget" not in response.json()["html"]
        assert client.get(url, headers=auth).json() == draft
    assert len(fake.calls) == len(state.zomak_ai.attempts) == 4


@pytest.mark.parametrize(
    ("kind", "status", "code"),
    [
        ("quota", 429, "ai_provider_quota"),
        ("timeout", 504, "ai_timeout"),
        ("blocked", 422, "ai_blocked"),
        ("unavailable", 503, "ai_unavailable"),
        ("authentication", 503, "ai_provider_auth"),
        ("model_unavailable", 503, "ai_model_unavailable"),
        ("incomplete", 502, "ai_invalid_proposal"),
    ],
)
def test_provider_error_status_without_retries(client, headers, kind, status, code):
    fake = install(client, ProviderError(kind, retry_after=2), gemini_max_retries=0)
    response = client.post(ENDPOINT, headers=headers(), json=PAGE)
    assert response.status_code == status
    assert response.json()["code"] == code
    assert len(fake.calls) == 1
    if status == 429:
        assert response.headers["Retry-After"] == "2"


def test_timeout_releases_concurrency_but_costs_one_attempt(client, headers):
    async def slow(**options):
        await asyncio.sleep(10)

    # Plazo holgado: el segundo pedido valida la propuesta dentro del mismo plazo y CI es lento.
    fake = install(client, slow, DEFAULT, gemini_timeout_seconds=0.5, gemini_max_retries=1)
    auth = headers()
    assert client.post(ENDPOINT, headers=auth, json=PAGE).status_code == 504
    assert len(client.app.state.zomak_ai.attempts) == len(fake.calls) == 1
    assert client.app.state.zomak_ai.active == 0
    assert client.post(ENDPOINT, headers=auth, json=PAGE).status_code == 200


def test_repair_uses_remaining_time_of_single_deadline(client, headers, caplog):
    async def first(**options):
        await asyncio.sleep(0.14)
        return Completion("{", Usage())

    async def second(**options):
        await asyncio.sleep(0.18)
        return Completion(json.dumps(DEFAULT), Usage())

    fake = install(client, first, second, gemini_timeout_seconds=0.25, gemini_max_retries=1)
    with caplog.at_level(logging.INFO, logger="uvicorn.error.zomak_ai"):
        response = client.post(ENDPOINT, headers=headers(), json=PAGE)
    assert response.status_code == 504 and response.json()["code"] == "ai_timeout"
    assert len(fake.calls) == len(client.app.state.zomak_ai.attempts) == 2
    assert 0 < fake.calls[1]["timeout"] < fake.calls[0]["timeout"] - 0.1
    assert attempt_logs(caplog)[1]["reason"] == "timeout"
    assert client.app.state.zomak_ai.active == 0


def test_bounds_and_private_input(client, headers):
    fake = install(client, DEFAULT, zomak_ai_max_input_chars=1000)
    auth = headers()
    for patch, expected in [
        ({"html": "<p>" + "x" * 2000 + "</p>"}, 413),
        ({"instruction": "Correo del cliente: cliente@privado.example"}, 422),
        ({"instruction": "Usa fixture-provider-key como nombre"}, 422),
        ({"instruction": "Sesión " + "ac" * 32}, 422),
        ({"preferences": {"style": "postgresql://operator:local-secret@example.test/demo"}}, 422),
        ({"scope": "component", "component": {"id": "missing"}}, 422),
        ({"html": "<script>alert(1)</script>"}, 422),
    ]:
        assert client.post(ENDPOINT, headers=auth, json={**PAGE, **patch}).status_code == expected
    assert not fake.calls
    assert not client.app.state.zomak_ai.attempts


def test_rate_limit_is_shared_by_managers_of_one_restaurant(client, headers):
    fake = install(client, DEFAULT, zomak_ai_requests_per_window=1, zomak_ai_rate_window_seconds=31)
    assert client.post(ENDPOINT, headers=headers(), json=PAGE).status_code == 200
    response = client.post(ENDPOINT, headers=headers("plataforma@demo.local"), json=PAGE)
    assert response.status_code == 429
    assert response.json()["code"] == "ai_restaurant_rate_limit"
    assert 1 <= int(response.headers["Retry-After"]) <= 31
    assert len(fake.calls) == 1


def test_user_limit_is_shared_across_restaurants(client, headers):
    platform = headers("plataforma@demo.local")
    other = restaurant_for_testing(client, platform)
    fake = install(client, DEFAULT, zomak_ai_requests_per_window=1)
    assert client.post(ENDPOINT, headers=platform, json=PAGE).status_code == 200
    blocked = client.post(other + "/page/ai/proposals", headers=platform, json=PAGE)
    assert blocked.status_code == 429 and blocked.json()["code"] == "ai_rate_limit"
    assert len(fake.calls) == 1


def test_global_minute_limit_across_users_and_restaurants(client, headers):
    platform = headers("plataforma@demo.local")
    other = restaurant_for_testing(client, platform)
    fake = install(client, DEFAULT, zomak_ai_global_requests_per_minute=1)
    assert client.post(ENDPOINT, headers=headers(), json=PAGE).status_code == 200
    response = client.post(other + "/page/ai/proposals", headers=platform, json=PAGE)
    assert response.status_code == 429 and response.json()["code"] == "ai_global_rate_limit"
    assert 1 <= int(response.headers["Retry-After"]) <= 60
    assert len(fake.calls) == 1


def test_global_daily_limit_counts_failures_and_expires(client, headers, monkeypatch):
    now = 100.0
    monkeypatch.setattr(service, "monotonic", lambda: now)
    fake = install(
        client, ProviderError("authentication"), DEFAULT, DEFAULT, zomak_ai_global_requests_per_day=2
    )
    auth = headers()
    assert client.post(ENDPOINT, headers=auth, json=PAGE).status_code == 503
    now += 61
    assert client.post(ENDPOINT, headers=auth, json=PAGE).status_code == 200
    now += 61
    response = client.post(ENDPOINT, headers=auth, json=PAGE)
    assert response.status_code == 429 and response.json()["code"] == "ai_daily_limit"
    assert int(response.headers["Retry-After"]) == 86400 - 122
    now = 100 + 86400
    assert client.post(ENDPOINT, headers=auth, json=PAGE).status_code == 200
    assert len(fake.calls) == 3


def test_concurrent_limit_does_not_block_health_or_other_routes(client, headers):
    started, finish = Event(), Event()

    async def slow(**options):
        started.set()
        assert await asyncio.to_thread(finish.wait, 10), "La prueba no liberó al proveedor simulado"
        return Completion(json.dumps(DEFAULT), Usage())

    fake = install(client, "{", slow, zomak_ai_max_concurrent=1, gemini_max_retries=1)
    auth = headers()
    with ThreadPoolExecutor(max_workers=1) as worker:
        pending = worker.submit(client.post, ENDPOINT, headers=auth, json=PAGE)
        try:
            assert started.wait(5)
            response = client.post(ENDPOINT, headers=auth, json=PAGE)
            assert response.status_code == 429 and response.json()["code"] == "ai_busy"
            assert int(response.headers["Retry-After"]) > 0
            assert client.get("/health").status_code == 200
            assert client.get("/ready").status_code == 200
            assert (
                client.patch(
                    "/api/restaurants/demo", headers=auth, json={"description": "Edición manual"}
                ).status_code
                == 200
            )
            assert not pending.done()
        finally:
            finish.set()
        assert pending.result(timeout=5).status_code == 200
    assert len(fake.calls) == len(client.app.state.zomak_ai.attempts) == 2
    assert client.app.state.zomak_ai.active == 0


@pytest.mark.parametrize(
    ("status", "body", "failure"),
    [
        (429, {}, "quota"),
        (503, {}, "unavailable"),
        (401, {}, "authentication"),
        (403, {}, "authentication"),
        (404, {}, "model_unavailable"),
        (400, {"error": {"details": [{"reason": "API_KEY_INVALID"}]}}, "authentication"),
        (400, {"error": {"message": "Detalles privados del servicio"}}, "rejected"),
        (200, {"candidates": [{"finishReason": "MAX_TOKENS"}]}, "incomplete"),
        (
            200,
            {
                "candidates": [
                    {"finishReason": "STOP", "content": {"parts": [{"thought": True, "text": "x"}]}}
                ]
            },
            "incomplete",
        ),
        (200, {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": "{}"}]}}]}, None),
    ],
)
def test_gemini_rest_contract(status, body, failure):
    def respond(request):
        assert request.url.path == "/v1beta/models/gemini-3.5-flash-lite:generateContent"
        assert not request.url.query
        assert request.headers["x-goog-api-key"] == "local-test-key"
        assert b"local-test-key" not in request.content
        payload = json.loads(request.content)
        assert payload["systemInstruction"]["parts"][0]["text"] == "system"
        assert payload["contents"][0]["parts"][0]["text"] == "context"
        assert payload["generationConfig"]["responseMimeType"] == "application/json"
        assert payload["generationConfig"]["responseJsonSchema"] == {"type": "object"}
        return httpx.Response(status, headers={"Retry-After": "12"}, json=body)

    provider = GeminiProvider(SecretStr("local-test-key"), transport=httpx.MockTransport(respond))
    call = provider.generate(
        model="gemini-3.5-flash-lite",
        system="system",
        context="context",
        schema={"type": "object"},
        max_tokens=8192,
        timeout=2,
    )
    if failure:
        with pytest.raises(ProviderError) as error:
            asyncio.run(call)
        assert error.value.kind == failure
        if failure == "quota":
            assert error.value.retry_after == 12
    else:
        assert asyncio.run(call).text == "{}"


@pytest.mark.parametrize(
    ("finish", "parts", "reason", "count", "status"),
    [
        ("STOP", [{"text": json.dumps(DEFAULT)}], None, 1, 200),
        ("MAX_TOKENS", [{"text": "{"}], "unexpected_finish", 2, 200),
        ("STOP", [{"thought": True, "text": "razonamiento simulado"}], "empty_response", 2, 200),
        ("SAFETY", [], "blocked", 1, 422),
        ("ESCALATION", [], "blocked", 1, 422),
        ("valor externo privado", [], "unexpected_finish", 1, 502),
        (None, [], "invalid_response", 2, 200),
    ],
)
def test_provider_finish_reasons_and_attempts(client, headers, caplog, finish, parts, reason, count, status):
    install(client, gemini_max_retries=1)
    ai = client.app.state.zomak_ai
    requests = []

    def respond(request):
        requests.append(request)
        if len(requests) == 1 and finish is None:
            return httpx.Response(200, content=b"not JSON")
        candidate = {"finishReason": finish, "content": {"parts": parts}}
        if len(requests) == 2:
            candidate = {"finishReason": "STOP", "content": {"parts": [{"text": json.dumps(DEFAULT)}]}}
        return httpx.Response(
            200,
            json={
                "candidates": [candidate],
                "usageMetadata": {
                    "promptTokenCount": 40,
                    "candidatesTokenCount": 60,
                    "totalTokenCount": 104,
                    "thoughtsTokenCount": 4,
                },
            },
        )

    ai.provider = GeminiProvider(ai.settings.gemini_api_key, transport=httpx.MockTransport(respond))
    with caplog.at_level(logging.INFO, logger="uvicorn.error.zomak_ai"):
        response = client.post(ENDPOINT, headers=headers(), json=PAGE)
    assert response.status_code == status
    assert len(ai.attempts) == len(requests) == count
    data = attempt_logs(caplog)
    assert len(data) == count and data[0]["reason"] == reason
    expected_finish = "UNKNOWN" if finish == "valor externo privado" else finish
    assert data[0]["finishReason"] == expected_finish
    assert data[0]["thoughtsTokenCount"] == (4 if finish else None)
    assert {item["request_id"] for item in data} == {response.headers["X-Request-ID"]}
    if count == 2:
        assert requests[1].url.path.endswith("gemini-3.1-flash-lite:generateContent")
    assert "valor externo privado" not in caplog.text
    assert "razonamiento simulado" not in caplog.text
    assert DEFAULT["summary"] not in caplog.text
