"""H1.2: the AI provider layer, driven by a fake transport (no network, no real key)."""

from __future__ import annotations

import json
import logging

import httpx
import pytest
from pydantic import SecretStr

from synapse_core.ai.provider import (
    DisabledProvider,
    Message,
    OpenAICompatibleProvider,
    provider_for,
)
from synapse_core.errors import ErrorCode, ServiceError
from synapse_core.settings import Settings

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def _ok_body(text: str = "module m for mcu on arduino_uno_r3\n") -> dict[str, object]:
    return {
        "model": "muse-ember",
        "choices": [{"message": {"role": "assistant", "content": text}}],
        "usage": {"prompt_tokens": 10, "completion_tokens": 5},
    }


def _transport(handler: object) -> httpx.MockTransport:
    return httpx.MockTransport(handler)  # type: ignore[arg-type]


async def test_openai_compatible_sends_the_right_request_and_parses() -> None:
    captured: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["auth"] = request.headers.get("authorization")
        captured["body"] = json.loads(request.content)
        return httpx.Response(200, json=_ok_body())

    p = OpenAICompatibleProvider(
        base_url="https://api.meta.ai/v1",
        api_key=SecretStr("sk-secret-value"),
        model="muse-ember",
        timeout_s=5,
        transport=_transport(handler),
    )
    out = await p.complete([Message("user", "blink an LED")], max_tokens=100)
    assert out.text.startswith("module m")
    assert out.usage.input_tokens == 10 and out.usage.output_tokens == 5
    assert captured["url"] == "https://api.meta.ai/v1/chat/completions"
    assert captured["auth"] == "Bearer sk-secret-value"
    body = captured["body"]
    assert isinstance(body, dict) and body["model"] == "muse-ember" and body["temperature"] == 0


async def test_http_error_becomes_ne1302() -> None:
    p = OpenAICompatibleProvider(
        base_url="https://api.meta.ai/v1",
        api_key=SecretStr("k"),
        model="muse-ember",
        timeout_s=5,
        transport=_transport(lambda _req: httpx.Response(500, json={"error": "boom"})),
    )
    with pytest.raises(ServiceError) as exc:
        await p.complete([Message("user", "x")], max_tokens=50)
    assert exc.value.code is ErrorCode.AI_REQUEST_FAILED


async def test_timeout_becomes_ne1302() -> None:
    def handler(_req: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("slow")

    p = OpenAICompatibleProvider(
        base_url="https://api.meta.ai/v1",
        api_key=SecretStr("k"),
        model="muse-ember",
        timeout_s=1,
        transport=_transport(handler),
    )
    with pytest.raises(ServiceError) as exc:
        await p.complete([Message("user", "x")], max_tokens=50)
    assert exc.value.code is ErrorCode.AI_REQUEST_FAILED


async def test_malformed_body_becomes_ne1302() -> None:
    p = OpenAICompatibleProvider(
        base_url="https://api.meta.ai/v1",
        api_key=SecretStr("k"),
        model="muse-ember",
        timeout_s=5,
        transport=_transport(lambda _req: httpx.Response(200, json={"nope": True})),
    )
    with pytest.raises(ServiceError) as exc:
        await p.complete([Message("user", "x")], max_tokens=50)
    assert exc.value.code is ErrorCode.AI_REQUEST_FAILED


async def test_disabled_provider_is_ne1301() -> None:
    with pytest.raises(ServiceError) as exc:
        await DisabledProvider().complete([Message("user", "x")], max_tokens=10)
    assert exc.value.code is ErrorCode.AI_NOT_CONFIGURED


def test_factory_returns_disabled_in_classic_mode() -> None:
    s = Settings(ai_mode="classic")
    assert isinstance(provider_for(s), DisabledProvider)


def test_factory_returns_disabled_without_key_or_url() -> None:
    assert isinstance(provider_for(Settings(ai_mode="assistant")), DisabledProvider)
    s = Settings(ai_mode="assistant", ai_base_url="https://api.meta.ai/v1")
    assert isinstance(provider_for(s), DisabledProvider)  # no key


def test_factory_builds_server_provider_in_assistant_mode() -> None:
    s = Settings(
        ai_mode="assistant",
        ai_base_url="https://api.meta.ai/v1",
        ai_api_key=SecretStr("k"),
        ai_model="muse-ember",
        ai_heavy_model="muse-spark-1.3",
    )
    p = provider_for(s)
    assert isinstance(p, OpenAICompatibleProvider) and p.model == "muse-ember"
    assert provider_for(s, heavy=True).model == "muse-spark-1.3"


def test_bring_your_own_key_builds_a_one_shot_provider() -> None:
    s = Settings(ai_mode="classic", ai_base_url="https://api.meta.ai/v1", ai_model="muse-ember")
    p = provider_for(s, byo_key=SecretStr("user-key"))
    assert isinstance(p, OpenAICompatibleProvider)


async def test_the_key_is_never_logged(caplog: pytest.LogCaptureFixture) -> None:
    key = "sk-must-not-appear-in-logs"
    p = OpenAICompatibleProvider(
        base_url="https://api.meta.ai/v1",
        api_key=SecretStr(key),
        model="muse-ember",
        timeout_s=5,
        transport=_transport(lambda _req: httpx.Response(503, json={"error": "down"})),
    )
    with caplog.at_level(logging.DEBUG), pytest.raises(ServiceError):
        await p.complete([Message("user", "x")], max_tokens=10)
    assert key not in caplog.text
