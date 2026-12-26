from __future__ import annotations

import hashlib
import inspect
import json
from dataclasses import dataclass
from typing import Any

from openai import AsyncOpenAI

from app.services.llm.contracts import LLMAdapter
from app.services.llm.orchestration_config import (
    LANE_NAMES,
    get_llm_orchestration,
)
from app.services.llm.registry import (
    get_llm_transport_catalog_entry,
    resolve_adapter,
)


class LLMLaneResolutionError(RuntimeError):
    """Raised when persisted lane configuration cannot become a live runtime."""


@dataclass(frozen=True)
class ResolvedLLMLane:
    """
    The runtime truth a business caller needs.

    The caller chooses a named lane. It does not know or care which connection,
    provider, transport, API model, profile basis, SDK client, or adapter is
    underneath.
    """

    lane_id: str

    connection_id: str
    provider_id: str
    transport_id: str

    model_id: str
    api_model_id: str
    profile_basis_model_id: str

    adapter: LLMAdapter


@dataclass
class _CachedLaneRuntime:
    """
    One independently owned SDK client per named lane.

    A lane-model change can reuse its client but receives a fresh adapter.
    A connection/auth/base-URL change replaces and closes the lane client.
    """

    client_fingerprint: str
    runtime_fingerprint: str

    client: Any
    adapter: LLMAdapter


_LANE_RUNTIME_CACHE: dict[str, _CachedLaneRuntime] = {}


def _fingerprint(value: object) -> str:
    payload = json.dumps(
        value,
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )

    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _require_mapping(
    value: object,
    *,
    description: str,
) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise LLMLaneResolutionError(
            f"{description} must be an object."
        )

    return value


def _find_connection(
    *,
    connections: list[dict[str, Any]],
    connection_id: str,
) -> dict[str, Any]:
    connection = next(
        (
            item
            for item in connections
            if item.get("id") == connection_id
        ),
        None,
    )

    if connection is None:
        raise LLMLaneResolutionError(
            f"Lane references unknown connection {connection_id!r}."
        )

    return connection


def _resolve_lane_model(
    *,
    connection: dict[str, Any],
    model_id: str,
) -> tuple[str, str]:
    """
    Return:

        api_model_id
        profile_basis_api_model_id

    Built-in catalog models use themselves as their profile basis.
    Custom models must explicitly name a built-in profile basis.
    """

    provider_id = connection.get("provider_id")
    transport_id = connection.get("transport_id")

    if not isinstance(provider_id, str) or not isinstance(transport_id, str):
        raise LLMLaneResolutionError(
            "Connection is missing provider_id or transport_id."
        )

    enabled_model_ids = connection.get("enabled_model_ids", [])

    if model_id not in enabled_model_ids:
        raise LLMLaneResolutionError(
            f"Model {model_id!r} is not enabled on connection "
            f"{connection.get('name', connection.get('id'))!r}."
        )

    catalog_entry = get_llm_transport_catalog_entry(
        provider_id=provider_id,
        transport_id=transport_id,
    )

    if catalog_entry is None:
        raise LLMLaneResolutionError(
            f"Unsupported provider/transport at runtime: "
            f"{provider_id}/{transport_id}."
        )

    built_in_models = {
        model["id"]: model
        for model in catalog_entry["transport"]["models"]
    }

    built_in_model = built_in_models.get(model_id)

    if built_in_model is not None:
        api_model_id = built_in_model["api_model_id"]

        return api_model_id, api_model_id

    custom_models = connection.get("custom_models", [])

    custom_model = next(
        (
            model
            for model in custom_models
            if model.get("id") == model_id
        ),
        None,
    )

    if custom_model is None:
        raise LLMLaneResolutionError(
            f"Model {model_id!r} is neither a built-in nor custom model "
            f"for connection {connection.get('name', connection.get('id'))!r}."
        )

    api_model_id = custom_model.get("api_model_id")
    profile_basis_model_id = custom_model.get(
        "profile_basis_model_id"
    )

    if not isinstance(api_model_id, str) or not api_model_id:
        raise LLMLaneResolutionError(
            f"Custom model {model_id!r} has no API model ID."
        )

    if not isinstance(profile_basis_model_id, str) or not profile_basis_model_id:
        raise LLMLaneResolutionError(
            f"Custom model {model_id!r} needs a profile basis before "
            "it can be used in a live lane."
        )

    profile_basis_model = built_in_models.get(profile_basis_model_id)

    if profile_basis_model is None:
        raise LLMLaneResolutionError(
            f"Custom model {model_id!r} references unknown profile basis "
            f"{profile_basis_model_id!r}."
        )

    return (
        api_model_id,
        profile_basis_model["api_model_id"],
    )


def _client_fingerprint(
    *,
    lane_id: str,
    connection: dict[str, Any],
) -> str:
    """
    This fingerprint intentionally excludes lane model selection.

    Changing Default from Terra to Astra should preserve the lane's client.
    Changing the connection, credentials, base URL, provider, or transport
    should replace it.
    """

    return _fingerprint(
        {
            "lane_id": lane_id,
            "connection_id": connection.get("id"),
            "provider_id": connection.get("provider_id"),
            "transport_id": connection.get("transport_id"),
            "base_url": connection.get("base_url"),
            "auth": connection.get("auth"),
        }
    )


def _runtime_fingerprint(
    *,
    client_fingerprint: str,
    model_id: str,
    api_model_id: str,
    profile_basis_model_id: str,
) -> str:
    return _fingerprint(
        {
            "client_fingerprint": client_fingerprint,
            "model_id": model_id,
            "api_model_id": api_model_id,
            "profile_basis_model_id": profile_basis_model_id,
        }
    )


def _build_lane_client(
    connection: dict[str, Any],
) -> AsyncOpenAI:
    """
    The first runtime road supports exactly what the current registry supports:
    OpenAI + Responses.

    When another provider/transport becomes real, its SDK client factory belongs
    here or in a provider-specific factory—not in callers.
    """

    provider_id = connection.get("provider_id")
    transport_id = connection.get("transport_id")

    if (provider_id, transport_id) != ("openai", "responses"):
        raise LLMLaneResolutionError(
            f"No SDK client factory exists yet for "
            f"{provider_id}/{transport_id}."
        )

    auth = _require_mapping(
        connection.get("auth"),
        description="Connection auth",
    )

    if auth.get("type") != "api_key":
        raise LLMLaneResolutionError(
            f"Unsupported auth type for {provider_id}/{transport_id}: "
            f"{auth.get('type')!r}."
        )

    api_key = auth.get("api_key")

    if not isinstance(api_key, str) or not api_key.strip():
        raise LLMLaneResolutionError(
            "Configured OpenAI connection has no API key."
        )

    client_kwargs: dict[str, Any] = {
        "api_key": api_key.strip(),
    }

    base_url = connection.get("base_url")
    if isinstance(base_url, str) and base_url.strip():
        client_kwargs["base_url"] = base_url.strip()

    return AsyncOpenAI(**client_kwargs)


async def _close_client(client: Any) -> None:
    close = getattr(client, "close", None)

    if close is None:
        return

    result = close()

    if inspect.isawaitable(result):
        await result


async def resolve_llm_lane(
    lane_id: str,
) -> ResolvedLLMLane:
    """
    Resolve one persisted lane into a live API model + lane-owned client +
    provider adapter.

    Existing callers do not use this yet. That is intentional: first prove this
    lookup/runtime seam in isolation, then migrate callers one at a time.
    """

    if lane_id not in LANE_NAMES:
        raise LLMLaneResolutionError(
            f"Unknown LLM lane {lane_id!r}."
        )

    orchestration = get_llm_orchestration()

    lanes = _require_mapping(
        orchestration.get("lanes"),
        description="LLM orchestration lanes",
    )

    raw_lane = lanes.get(lane_id)

    if raw_lane is None:
        raise LLMLaneResolutionError(
            f"LLM lane {lane_id!r} is not assigned."
        )

    lane = _require_mapping(
        raw_lane,
        description=f"LLM lane {lane_id!r}",
    )

    connection_id = lane.get("connection_id")
    model_id = lane.get("model_id")

    if not isinstance(connection_id, str) or not connection_id:
        raise LLMLaneResolutionError(
            f"LLM lane {lane_id!r} has no connection_id."
        )

    if not isinstance(model_id, str) or not model_id:
        raise LLMLaneResolutionError(
            f"LLM lane {lane_id!r} has no model_id."
        )

    connections = orchestration.get("connections")

    if not isinstance(connections, list):
        raise LLMLaneResolutionError(
            "LLM orchestration connections must be a list."
        )

    connection = _find_connection(
        connections=connections,
        connection_id=connection_id,
    )

    provider_id = connection.get("provider_id")
    transport_id = connection.get("transport_id")

    if not isinstance(provider_id, str) or not provider_id:
        raise LLMLaneResolutionError(
            f"Connection {connection_id!r} has no provider_id."
        )

    if not isinstance(transport_id, str) or not transport_id:
        raise LLMLaneResolutionError(
            f"Connection {connection_id!r} has no transport_id."
        )

    api_model_id, profile_basis_model_id = _resolve_lane_model(
        connection=connection,
        model_id=model_id,
    )

    client_fingerprint = _client_fingerprint(
        lane_id=lane_id,
        connection=connection,
    )

    runtime_fingerprint = _runtime_fingerprint(
        client_fingerprint=client_fingerprint,
        model_id=model_id,
        api_model_id=api_model_id,
        profile_basis_model_id=profile_basis_model_id,
    )

    cached = _LANE_RUNTIME_CACHE.get(lane_id)

    if cached is None or cached.client_fingerprint != client_fingerprint:
        old_client = cached.client if cached else None

        client = _build_lane_client(connection)

        adapter = resolve_adapter(
            provider=provider_id,
            transport=transport_id,
            client=client,
            profile_basis_model=profile_basis_model_id,
        )

        _LANE_RUNTIME_CACHE[lane_id] = _CachedLaneRuntime(
            client_fingerprint=client_fingerprint,
            runtime_fingerprint=runtime_fingerprint,
            client=client,
            adapter=adapter,
        )

        # A lane is deliberately isolated from the others, so a lane connection
        # switch cannot close a client used by Default/Heavy/Utility elsewhere.
        if old_client is not None:
            await _close_client(old_client)

    elif cached.runtime_fingerprint != runtime_fingerprint:
        cached.adapter = resolve_adapter(
            provider=provider_id,
            transport=transport_id,
            client=cached.client,
            profile_basis_model=profile_basis_model_id,
        )
        cached.runtime_fingerprint = runtime_fingerprint

    cached = _LANE_RUNTIME_CACHE[lane_id]

    return ResolvedLLMLane(
        lane_id=lane_id,
        connection_id=connection_id,
        provider_id=provider_id,
        transport_id=transport_id,
        model_id=model_id,
        api_model_id=api_model_id,
        profile_basis_model_id=profile_basis_model_id,
        adapter=cached.adapter,
    )


async def close_llm_lane_runtimes() -> None:
    """
    Future application-shutdown hook.

    It is safe to call repeatedly, and gives AsyncOpenAI clients an explicit
    cleanup path instead of relying on garbage collection.
    """

    cached_runtimes = list(_LANE_RUNTIME_CACHE.values())
    _LANE_RUNTIME_CACHE.clear()

    for runtime in cached_runtimes:
        await _close_client(runtime.client)

async def run_llm_lane(
    *,
    lane_id: str,
    dev_prompt: str,
    user_assistant_messages: list[dict[str, Any]] | None = None,
    prompt_type: str = "default",
    tools: list[dict[str, Any]] | None = None,
    handlers: dict[str, Any] | None = None,
    tool_choice: Any = None,
    ui_meta: dict[str, Any] | None = None,
    max_tool_turns: int = 4,
) -> dict[str, Any]:
    """
    Provider-neutral façade for normal application callers.

    A caller selects a named lane. This layer owns lane resolution, adapter/
    client selection, and today's prompt_type-based status delivery. The generic
    orchestrator remains unaware of WebUI, Discord, or other delivery surfaces.
    """
    from app.config import muse_settings
    from app.core.conversation.status_sinks import resolve_status_sink
    from app.interfaces.websocket_server import broadcast_message
    from app.services.llm.orchestrator import get_model_response

    lane = await resolve_llm_lane(lane_id)

    muse_name = muse_settings.get_section(
        "muse_config"
    ).get("MUSE_NAME")

    status_callback = resolve_status_sink(
        prompt_type=prompt_type,
        muse_name=muse_name,
        broadcast_message=broadcast_message,
    )

    return await get_model_response(
        lane=lane,
        dev_prompt=dev_prompt,
        user_assistant_messages=user_assistant_messages,
        prompt_type=prompt_type,
        tools=tools,
        handlers=handlers,
        tool_choice=tool_choice,
        ui_meta=ui_meta,
        max_tool_turns=max_tool_turns,
        status_callback=status_callback,
    )