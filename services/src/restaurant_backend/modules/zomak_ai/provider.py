import json
from dataclasses import dataclass
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from typing import Protocol

import httpx

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/"
MAX_RESPONSE_BYTES = 2_000_000


@dataclass(frozen=True)
class Usage:
    input_tokens: int | None = None
    output_tokens: int | None = None
    total_tokens: int | None = None


@dataclass(frozen=True)
class Completion:
    text: str
    usage: Usage


class ProviderError(Exception):
    def __init__(self, kind, *, retry_after=0, usage=Usage()):
        super().__init__(kind)
        self.kind = kind
        self.retry_after = retry_after
        self.usage = usage


class DesignProvider(Protocol):
    async def generate(
        self, *, model: str, system: str, context: str, schema: dict, max_tokens: int, timeout: float
    ) -> Completion: ...


def _retry_after(value):
    if value.isdecimal() and len(value) < 7:
        return int(value)
    try:
        until = parsedate_to_datetime(value)
        return max(0, int((until - datetime.now(UTC)).total_seconds()) + 1)
    except (TypeError, ValueError, OverflowError):
        return 0


def _usage(data):
    def count(name):
        value = data.get(name)
        return value if type(value) is int and value >= 0 else None

    if not isinstance(data, dict):
        return Usage()
    return Usage(count("promptTokenCount"), count("candidatesTokenCount"), count("totalTokenCount"))


class GeminiProvider:
    def __init__(self, api_key, *, transport=None):
        self.api_key = api_key
        self.transport = transport

    async def generate(self, *, model, system, context, schema, max_tokens, timeout):
        key = self.api_key.get_secret_value().strip() if self.api_key else ""
        if not key:
            raise ProviderError("unconfigured")
        payload = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": context}]}],
            "generationConfig": {
                "candidateCount": 1,
                "maxOutputTokens": max_tokens,
                "responseMimeType": "application/json",
                "responseJsonSchema": schema,
                "thinkingConfig": {"thinkingLevel": "MINIMAL"},
            },
        }
        try:
            async with (
                httpx.AsyncClient(
                    transport=self.transport,
                    limits=httpx.Limits(max_connections=1),
                    timeout=httpx.Timeout(timeout, connect=min(timeout, 10)),
                    follow_redirects=False,
                    trust_env=False,
                ) as client,
                client.stream(
                    "POST",
                    f"{GEMINI_URL}{model}:generateContent",
                    headers={"x-goog-api-key": key},
                    json=payload,
                ) as response,
            ):
                status = response.status_code
                if status in {429, 503}:
                    delay = response.headers.get("retry-after", "")
                    kind = "quota" if status == 429 else "unavailable"
                    raise ProviderError(kind, retry_after=_retry_after(delay))
                if status == 404:
                    raise ProviderError("model_unavailable")
                if status >= 500:
                    raise ProviderError("unavailable")
                if status != 200:
                    raise ProviderError("rejected")
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    body.extend(chunk)
                    if len(body) > MAX_RESPONSE_BYTES:
                        raise ProviderError("invalid_response")
        except httpx.TimeoutException:
            raise ProviderError("timeout") from None
        except httpx.RequestError:
            raise ProviderError("unavailable") from None

        usage = Usage()
        try:
            result = json.loads(body)
            usage = _usage(result.get("usageMetadata"))
            if (result.get("promptFeedback") or {}).get("blockReason"):
                raise ProviderError("blocked", usage=usage)
            candidate = result["candidates"][0]
            finish = candidate.get("finishReason")
            if finish in {"SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"}:
                raise ProviderError("blocked", usage=usage)
            if finish != "STOP":
                raise ProviderError("incomplete", usage=usage)
            output = "".join(
                part.get("text", "") for part in candidate["content"]["parts"] if not part.get("thought")
            )
        except (ValueError, AttributeError, KeyError, IndexError, TypeError):
            raise ProviderError("invalid_response", usage=usage) from None
        if not output.strip():
            raise ProviderError("incomplete", usage=usage)
        return Completion(output, usage)
