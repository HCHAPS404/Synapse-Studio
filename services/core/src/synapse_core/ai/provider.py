"""The AI provider layer (H1): one interface over any OpenAI-compatible chat model.

The model, base URL and key come from settings or, for bring-your-own, from one request.
The key is never logged (the logging filter redacts `authorization` and key-shaped
values) and never stored. Classic mode has no provider and raises `NE1301`.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Literal, Protocol

import httpx
from pydantic import SecretStr

from synapse_core.errors import ErrorCode, ServiceError
from synapse_core.settings import Settings

log = logging.getLogger(__name__)

Role = Literal["system", "user", "assistant"]


@dataclass(frozen=True)
class Message:
    """One chat turn."""

    role: Role
    content: str


@dataclass(frozen=True)
class Usage:
    """Token accounting reported by the model, best effort (zeros if absent)."""

    input_tokens: int = 0
    output_tokens: int = 0


@dataclass(frozen=True)
class Completion:
    """A model reply."""

    text: str
    model: str
    usage: Usage


class Provider(Protocol):
    """Anything that can turn a list of messages into a completion."""

    model: str

    async def complete(self, messages: list[Message], *, max_tokens: int) -> Completion: ...


class DisabledProvider:
    """Classic mode: no model configured. Every call is a clean `NE1301`."""

    model = "none"

    async def complete(self, messages: list[Message], *, max_tokens: int) -> Completion:
        raise ServiceError(
            ErrorCode.AI_NOT_CONFIGURED,
            "the AI assistant is off; set SYNAPSE_AI_MODE=assistant and the SYNAPSE_AI_* keys",
        )


class OpenAICompatibleProvider:
    """Calls a `/chat/completions` endpoint (Meta api.meta.ai/v1, the Neon AI Gateway, or
    any OpenAI-shaped API). The key is sent as a bearer token and never logged.

    A dependency-injected `transport` lets tests drive it without the network.
    """

    def __init__(
        self,
        *,
        base_url: str,
        api_key: SecretStr,
        model: str,
        timeout_s: float,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._key = api_key
        self.model = model
        self._timeout_s = timeout_s
        self._transport = transport

    async def complete(self, messages: list[Message], *, max_tokens: int) -> Completion:
        payload = {
            "model": self.model,
            "messages": [{"role": m.role, "content": m.content} for m in messages],
            "max_tokens": max_tokens,
            "temperature": 0,  # deterministic: the compiler, not luck, decides correctness
        }
        headers = {"Authorization": f"Bearer {self._key.get_secret_value()}"}
        try:
            async with httpx.AsyncClient(
                timeout=self._timeout_s, transport=self._transport
            ) as client:
                resp = await client.post(
                    f"{self._base_url}/chat/completions", json=payload, headers=headers
                )
        except httpx.HTTPError as exc:
            # The exception type only; never the request (it carries the key).
            log.warning("AI request failed", extra={"error": type(exc).__name__})
            raise ServiceError(
                ErrorCode.AI_REQUEST_FAILED, "the AI provider did not answer"
            ) from exc
        if resp.status_code >= 400:
            log.warning("AI provider error", extra={"status": resp.status_code})
            raise ServiceError(
                ErrorCode.AI_REQUEST_FAILED,
                f"the AI provider returned HTTP {resp.status_code}",
            )
        return _parse_completion(resp.json(), self.model)


def _parse_completion(body: object, model: str) -> Completion:
    """Reads the OpenAI-shaped response, tolerant of missing usage."""
    if not isinstance(body, dict):
        raise ServiceError(ErrorCode.AI_REQUEST_FAILED, "the AI provider sent an unexpected body")
    choices = body.get("choices")
    if not isinstance(choices, list) or not choices:
        raise ServiceError(ErrorCode.AI_REQUEST_FAILED, "the AI provider returned no choices")
    message = choices[0].get("message") if isinstance(choices[0], dict) else None
    content = message.get("content") if isinstance(message, dict) else None
    if not isinstance(content, str):
        raise ServiceError(ErrorCode.AI_REQUEST_FAILED, "the AI provider returned no text")
    usage_raw = body.get("usage") if isinstance(body.get("usage"), dict) else {}
    usage = Usage(
        input_tokens=int(usage_raw.get("prompt_tokens", 0) or 0),
        output_tokens=int(usage_raw.get("completion_tokens", 0) or 0),
    )
    return Completion(text=content, model=str(body.get("model", model)), usage=usage)


def provider_for(
    settings: Settings,
    *,
    byo_key: SecretStr | None = None,
    heavy: bool = False,
    transport: httpx.AsyncBaseTransport | None = None,
) -> Provider:
    """Builds the provider for a request.

    - bring-your-own: a one-shot provider from `byo_key` (used once, never stored).
    - assistant mode: the server provider from `SYNAPSE_AI_*`.
    - classic mode or no base URL/key: `DisabledProvider` (callers get `NE1301`).
    `heavy` selects `ai_heavy_model` when set (for retries or hard tasks).
    """
    model = (settings.ai_heavy_model if heavy and settings.ai_heavy_model else settings.ai_model)
    if byo_key is not None:
        if not settings.ai_base_url:
            return DisabledProvider()
        return OpenAICompatibleProvider(
            base_url=settings.ai_base_url,
            api_key=byo_key,
            model=model,
            timeout_s=settings.ai_timeout_s,
            transport=transport,
        )
    if settings.ai_mode != "assistant" or not settings.ai_base_url or settings.ai_api_key is None:
        return DisabledProvider()
    return OpenAICompatibleProvider(
        base_url=settings.ai_base_url,
        api_key=settings.ai_api_key,
        model=model,
        timeout_s=settings.ai_timeout_s,
        transport=transport,
    )
