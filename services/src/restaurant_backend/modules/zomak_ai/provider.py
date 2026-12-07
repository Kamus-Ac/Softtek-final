import json
from dataclasses import dataclass
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from typing import Protocol

import httpx

from restaurant_backend.modules.zomak_ai.diagnostics import Reason, Subreason

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/"
MAX_RESPONSE_BYTES = 2_000_000
MAX_ERROR_BYTES = 16_384
BLOCKED_FINISH_REASONS = {
    "SAFETY",
    "RECITATION",
    "BLOCKLIST",
    "PROHIBITED_CONTENT",
    "SPII",
    "ESCALATION",
    "IMAGE_SAFETY",
    "IMAGE_PROHIBITED_CONTENT",
    "IMAGE_RECITATION",
    "PUP_LIMITED_DISABLED",
}
KNOWN_FINISH_REASONS = BLOCKED_FINISH_REASONS | {
    "STOP",
    "MAX_TOKENS",
    "FINISH_REASON_UNSPECIFIED",
    "LANGUAGE",
    "OTHER",
    "MALFORMED_FUNCTION_CALL",
    "IMAGE_OTHER",
    "NO_IMAGE",
    "UNEXPECTED_TOOL_CALL",
    "TOO_MANY_TOOL_CALLS",
    "MISSING_THOUGHT_SIGNATURE",
    "MALFORMED_RESPONSE",
    "CONTINUATION",
}


@dataclass(frozen=True)
class Usage:
    input_tokens: int | None = None
    output_tokens: int | None = None
    total_tokens: int | None = None
    thoughts_tokens: int | None = None


@dataclass(frozen=True)
class Completion:
    text: str
    usage: Usage
    finish_reason: str = "STOP"


class ProviderError(Exception):
    def __init__(
        self,
        kind,
        *,
        retry_after=0,
        usage=Usage(),
        reason=None,
        finish_reason=None,
        subreason: Subreason | None = None,
    ):
        super().__init__(kind)
        self.kind = kind
        self.retry_after = retry_after
        self.usage = usage
        self.reason = reason or kind
        self.subreason = subreason
        self.finish_reason = safe_finish_reason(finish_reason)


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
    return Usage(
        count("promptTokenCount"),
        count("candidatesTokenCount"),
        count("totalTokenCount"),
        count("thoughtsTokenCount"),
    )


def safe_finish_reason(value):
    if value is None:
        return None
    return value if isinstance(value, str) and value in KNOWN_FINISH_REASONS else "UNKNOWN"


async def _error_reason(response):
    body = bytearray()
    async for chunk in response.aiter_bytes():
        if len(body) + len(chunk) > MAX_ERROR_BYTES:
            return "rejected"
        body.extend(chunk)
    try:
        details = json.loads(body)["error"].get("details", [])
        if any(item.get("reason", "").startswith("API_KEY_") for item in details):
            return "authentication"
    except (ValueError, KeyError, AttributeError, TypeError, RecursionError):
        pass
    return "rejected"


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
                if status == 429 or status >= 500:
                    kind = "quota" if status == 429 else "unavailable"
                    delay = _retry_after(response.headers.get("retry-after", ""))
                    raise ProviderError(kind, retry_after=delay)
                if status == 404:
                    raise ProviderError("model_unavailable")
                if status in {401, 403}:
                    raise ProviderError("authentication")
                if status == 400:
                    raise ProviderError(await _error_reason(response))
                if status != 200:
                    raise ProviderError("rejected")
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(body) + len(chunk) > MAX_RESPONSE_BYTES:
                        raise ProviderError("invalid_response", reason=Reason.LENGTH_EXCEEDED)
                    body.extend(chunk)
        except httpx.TimeoutException:
            raise ProviderError("timeout") from None
        except httpx.RequestError:
            raise ProviderError("unavailable") from None

        usage = Usage()
        finish = None
        try:
            result = json.loads(body)
            usage = _usage(result.get("usageMetadata"))
            if (result.get("promptFeedback") or {}).get("blockReason"):
                raise ProviderError("blocked", usage=usage)
            candidate = result["candidates"][0]
            finish = safe_finish_reason(candidate.get("finishReason"))
            if finish in BLOCKED_FINISH_REASONS:
                raise ProviderError("blocked", usage=usage, finish_reason=finish)
            if finish != "STOP":
                raise ProviderError(
                    "incomplete", usage=usage, reason=Reason.UNEXPECTED_FINISH, finish_reason=finish
                )
            output = "".join(
                part.get("text", "") for part in candidate["content"]["parts"] if not part.get("thought")
            )
        except (ValueError, AttributeError, KeyError, IndexError, TypeError, RecursionError):
            raise ProviderError(
                "invalid_response", usage=usage, reason=Reason.INVALID_RESPONSE, finish_reason=finish
            ) from None
        if not output.strip():
            raise ProviderError("incomplete", usage=usage, reason=Reason.EMPTY_RESPONSE, finish_reason=finish)
        return Completion(output, usage, finish)
