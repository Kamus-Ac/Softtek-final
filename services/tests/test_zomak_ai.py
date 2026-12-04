import asyncio
import json
import logging

import httpx
import pytest
from pydantic import SecretStr, ValidationError
from sqlalchemy import text

from restaurant_backend.core.errors import DomainError
from restaurant_backend.modules.zomak_ai.contracts import DesignProposal, DesignRequest, proposal_schema
from restaurant_backend.modules.zomak_ai.provider import Completion, GeminiProvider, ProviderError, Usage
from restaurant_backend.modules.zomak_ai.service import RestaurantContext, ZomakAI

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
    "widgets": [],
}


def test_widget_count_limit_is_enforced_locally():
    assert "maxItems" not in proposal_schema("page")["properties"]["widgets"]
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
    config = client.app.state.settings.model_copy(update=settings)
    client.app.state.zomak_ai = ZomakAI(config, provider)
    return provider


def test_authorization_and_restaurant_isolation(client, headers):
    provider = install(client, DEFAULT)
    platform = headers("plataforma@demo.local")
    other = client.post(
        "/api/restaurants",
        headers=platform,
        json={"name": "Cocina Sur AI", "slug": "cocina-sur-ai", "city": "Mérida"},
    ).json()["id"]
    other_endpoint = f"/api/restaurants/{other}/page/ai/proposals"
    assert client.post(ENDPOINT, json=PAGE).status_code == 401
    assert client.post(ENDPOINT, headers=headers("mesero@demo.local"), json=PAGE).status_code == 403
    assert client.post(ENDPOINT, headers=headers("cliente@demo.local"), json=PAGE).status_code == 403
    assert client.post(other_endpoint, headers=headers(), json=PAGE).status_code == 403
    assert provider.calls == []
    response = client.post(other_endpoint, headers=platform, json=PAGE)
    assert response.status_code == 200, response.text
    sent = json.loads(provider.calls[0]["context"])
    assert sent["restaurant"]["name"] == "Cocina Sur AI"
    assert sent["restaurant"]["city"] == "Mérida"
    assert "Casa Demo" not in provider.calls[0]["context"]


def test_uses_unsaved_layout_and_catalogue_without_sending_private_copy(client, headers, caplog):
    auth = headers()
    before = client.get(BASE, headers=auth).json()
    history = client.get(BASE + "/history", headers=auth).json()
    widget_html = '<section id="menu_nuevo" class="builder-restaurant-widget"></section>'
    widget = {
        "elementId": "menu_nuevo",
        "type": "restaurant-menu",
        "options": {"menuTitle": "Carta", "menuLayout": "grid", "showDescriptions": True},
    }

    async def generate(**options):
        # A SQLite write can start while generation is in progress.
        with client.app.state.database.sessions() as db:
            db.execute(text("PRAGMA busy_timeout=10"))
            db.execute(text("BEGIN IMMEDIATE"))
        return Completion(
            json.dumps(
                {
                    **DEFAULT,
                    "html": DEFAULT["html"].replace("</main>", widget_html + "</main>"),
                    "widgets": [widget],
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
    sent = json.loads(model.calls[0]["context"])
    assert sent["restaurant"]["name"] == "Casa Demo"
    assert sent["preferences"]["device"] == "mobile"
    assert sent["instruction"] == PAGE["instruction"]
    assert '<section id="cover">' in sent["currentHtml"]
    assert "ZOMAK_COPY_" in sent["currentHtml"]
    assert "gap: 18px" in sent["currentCss"]
    assert sent["widgetCatalog"]["restaurant-menu"]["fields"]["menuLayout"]["options"] == ["list", "grid"]
    for private in (
        "Cliente particular",
        "ticket 134",
        "llave=x",
        "nota privada",
        "admin@demo.local",
        "privado",
    ):
        assert private not in model.calls[0]["context"]
        assert private not in caplog.text
    assert "duration_ms=" in caplog.text and "input_tokens=40 output_tokens=60" in caplog.text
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
    fake = install(client, proposal, gemini_fallback_model="")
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


def test_retries_redesign_with_an_existing_id_used_on_a_different_tag(client, headers):
    wrong_tag = {
        **DEFAULT,
        "html": DEFAULT["html"]
        .replace('<section id="cover">', '<header id="cover">')
        .replace("</section>", "</header>"),
    }
    fake = install(client, wrong_tag, DEFAULT)

    response = client.post(
        ENDPOINT, headers=headers(), json={**PAGE, "instruction": "Haz una página elegante"}
    )

    assert response.status_code == 200, response.text
    assert response.json()["html"] == DEFAULT["html"]
    assert len(fake.calls) == 2


def test_retains_existing_widgets_and_rejects_unmatched_or_invented_availability(client, headers):
    section = '<section id="booking" class="builder-restaurant-widget"></section>'
    existing = {
        "elementId": "booking",
        "type": "restaurant-reservation",
        "options": {"heading": "Reserva", "description": "", "buttonText": "Reservar", "alignment": "left"},
    }
    availability = {
        "elementId": "availability",
        "type": "restaurant-availability",
        "options": {
            "heading": "Disponibilidad",
            "layout": "list",
            "date": "2030-10-16",
            "time": "14:00",
            "guests": "2",
        },
    }
    new_html = section + '<section id="availability" class="builder-restaurant-widget"></section>'
    install(
        client,
        DEFAULT,
        {**DEFAULT, "html": new_html, "widgets": [availability]},
        {**DEFAULT, "html": section},
        gemini_fallback_model="",
    )
    auth = headers()
    request = {**PAGE, "html": PAGE["html"] + section}
    assert client.post(ENDPOINT, headers=auth, json=request).status_code == 422
    request["widgets"] = [existing]
    assert client.post(ENDPOINT, headers=auth, json=request).status_code == 502
    assert client.post(ENDPOINT, headers=auth, json=request).status_code == 502
    assert client.post(ENDPOINT, headers=auth, json=request).json()["html"] == section


def test_retry_then_fallback_respects_retry_after(client, headers):
    fake = install(client, ProviderError("unavailable"), ProviderError("quota", retry_after=30), DEFAULT)
    assert client.post(ENDPOINT, headers=headers(), json=PAGE).status_code == 200
    assert [call["model"] for call in fake.calls] == [
        "gemini-3.5-flash-lite",
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
    ]


def test_invalid_json_falls_back_once(client, headers):
    fake = install(client, "{", DEFAULT)
    assert client.post(ENDPOINT, headers=headers(), json=PAGE).status_code == 200
    assert [call["model"] for call in fake.calls] == ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]


@pytest.mark.parametrize(
    ("kind", "status"), [("quota", 429), ("timeout", 504), ("blocked", 422), ("unavailable", 503)]
)
def test_provider_error_status_without_retries(client, headers, kind, status):
    fake = install(client, ProviderError(kind, retry_after=2), gemini_max_retries=0, gemini_fallback_model="")
    response = client.post(ENDPOINT, headers=headers(), json=PAGE)
    assert response.status_code == status
    assert len(fake.calls) == 1
    if status == 429:
        assert response.headers["Retry-After"] == "2"


def test_timeout_cancels_attempt_and_falls_back(client, headers):
    async def slow(**options):
        await asyncio.sleep(10)

    fake = install(client, slow, DEFAULT, gemini_attempt_timeout_seconds=0.02, gemini_max_retries=0)
    assert client.post(ENDPOINT, headers=headers(), json=PAGE).status_code == 200
    assert len(fake.calls) == 2
    assert client.app.state.zomak_ai.active == 0


def test_bounds_and_private_input(client, headers):
    fake = install(client, DEFAULT, zomak_ai_max_input_chars=1000)
    auth = headers()
    for patch, expected in [
        ({"html": "<p>" + "x" * 2000 + "</p>"}, 413),
        ({"instruction": "Correo del cliente: cliente@privado.example"}, 422),
        ({"scope": "component", "component": {"id": "missing"}}, 422),
        ({"html": "<script>alert(1)</script>"}, 422),
    ]:
        assert client.post(ENDPOINT, headers=auth, json={**PAGE, **patch}).status_code == expected
    assert not fake.calls


def test_rate_limit_is_shared_by_managers_of_one_restaurant(client, headers):
    fake = install(client, DEFAULT, zomak_ai_requests_per_window=1, zomak_ai_rate_window_seconds=31)
    assert client.post(ENDPOINT, headers=headers(), json=PAGE).status_code == 200
    response = client.post(ENDPOINT, headers=headers("plataforma@demo.local"), json=PAGE)
    assert response.status_code == 429
    assert response.json()["code"] == "ai_rate_limit"
    assert 1 <= int(response.headers["Retry-After"]) <= 31
    assert len(fake.calls) == 1


def test_concurrent_limit_keeps_an_admitted_generation_running(client):
    async def run():
        started, finish = asyncio.Event(), asyncio.Event()

        async def slow(**options):
            started.set()
            await finish.wait()
            return Completion(json.dumps(DEFAULT), Usage())

        fake = install(client, slow, zomak_ai_max_concurrent=1)
        engine = client.app.state.zomak_ai
        data = DesignRequest.model_validate(PAGE)
        pending = asyncio.create_task(engine.propose(data, RestaurantContext("u1", "r1", {})))
        await started.wait()
        try:
            with pytest.raises(DomainError) as error:
                await engine.propose(data, RestaurantContext("u2", "r2", {}))
            assert error.value.code == "ai_busy"
            assert len(fake.calls) == 1
        finally:
            finish.set()
            await pending
        assert engine.active == 0

    asyncio.run(run())


@pytest.mark.parametrize(
    ("status", "body", "failure"),
    [
        (429, {}, "quota"),
        (503, {}, "unavailable"),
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
