from __future__ import annotations

from copy import deepcopy
from uuid import uuid4

from app.config import muse_settings
from app.services.llm.registry import get_llm_transport_catalog_entry


DEFAULT_LLM_ORCHESTRATION = {
    "schema_version": 1,
    "connections": [],
    "lanes": {
        "default": None,
        "heavy": None,
        "utility": None,
    },
}


class LLMOrchestrationConfigError(ValueError):
    pass


class LLMConnectionNotFoundError(KeyError):
    pass


def _new_connection_id() -> str:
    return f"conn_{uuid4().hex}"


def _new_custom_model_id() -> str:
    return f"custom_{uuid4().hex}"


def _normalize_orchestration(raw: object) -> dict:
    """
    Return the v1 shape even if the Mongo section is absent or partial.

    This lets a genuinely new install load the zero-state without requiring a
    hand-created Mongo stub first.
    """
    source = raw if isinstance(raw, dict) else {}

    connections = source.get("connections")
    if not isinstance(connections, list):
        connections = []

    lanes = source.get("lanes")
    if not isinstance(lanes, dict):
        lanes = {}

    return {
        "schema_version": 1,
        "connections": deepcopy(connections),
        "lanes": {
            "default": lanes.get("default"),
            "heavy": lanes.get("heavy"),
            "utility": lanes.get("utility"),
        },
    }


def get_llm_orchestration() -> dict:
    raw = muse_settings.get_section("llm_orchestration", {})
    return _normalize_orchestration(raw)


def _save_llm_orchestration(orchestration: dict) -> None:
    muse_settings.update_section("llm_orchestration", orchestration)


def _require_string(value: object, field_name: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise LLMOrchestrationConfigError(
            f"{field_name} must be a non-empty string."
        )

    return value.strip()


def _normalize_connection(
    payload: object,
    *,
    existing_connection: dict | None = None,
) -> dict:
    if not isinstance(payload, dict):
        raise LLMOrchestrationConfigError(
            "Connection payload must be an object."
        )

    name = _require_string(payload.get("name"), "Connection name")
    provider_id = _require_string(payload.get("provider_id"), "Provider")
    transport_id = _require_string(payload.get("transport_id"), "Transport")

    catalog_entry = get_llm_transport_catalog_entry(
        provider_id=provider_id,
        transport_id=transport_id,
    )

    if catalog_entry is None:
        raise LLMOrchestrationConfigError(
            f"Unsupported provider/transport: {provider_id}/{transport_id}."
        )

    provider = catalog_entry["provider"]
    transport = catalog_entry["transport"]

    raw_base_url = payload.get("base_url")
    base_url = raw_base_url.strip() if isinstance(raw_base_url, str) else ""

    if provider["requires_base_url"] and not base_url:
        raise LLMOrchestrationConfigError(
            "Base URL is required for this provider."
        )

    if not provider["requires_base_url"] and base_url:
        raise LLMOrchestrationConfigError(
            "This provider does not accept a custom base URL."
        )

    raw_auth = payload.get("auth")
    auth_input = raw_auth if isinstance(raw_auth, dict) else {}

    auth_type = _require_string(auth_input.get("type"), "Authentication type")

    if auth_type not in transport["auth_types"]:
        raise LLMOrchestrationConfigError(
            f"Authentication type {auth_type!r} is not supported for "
            f"{provider_id}/{transport_id}."
        )

    auth = {"type": auth_type}

    if auth_type == "api_key":
        raw_api_key = auth_input.get("api_key")
        api_key = raw_api_key.strip() if isinstance(raw_api_key, str) else ""

        # An edit may intentionally omit the secret if a future UI uses a
        # "leave unchanged" blank field. The current UI re-sends it, but this
        # makes the endpoint sane in both cases.
        if not api_key and existing_connection:
            existing_auth = existing_connection.get("auth", {})
            if existing_auth.get("type") == "api_key":
                api_key = existing_auth.get("api_key", "")

        if not api_key:
            raise LLMOrchestrationConfigError(
                "An API key is required for this connection."
            )

        auth["api_key"] = api_key

    built_in_models = {
        model["id"]: model
        for model in transport["models"]
    }

    raw_custom_models = payload.get("custom_models", [])
    if not isinstance(raw_custom_models, list):
        raise LLMOrchestrationConfigError(
            "custom_models must be a list."
        )

    custom_models = []
    custom_ids: set[str] = set()
    custom_api_model_ids: set[str] = set()

    for raw_model in raw_custom_models:
        if not isinstance(raw_model, dict):
            raise LLMOrchestrationConfigError(
                "Each custom model must be an object."
            )

        custom_id = raw_model.get("id")
        if not isinstance(custom_id, str) or not custom_id.strip():
            custom_id = _new_custom_model_id()
        else:
            custom_id = custom_id.strip()

        if custom_id in built_in_models:
            raise LLMOrchestrationConfigError(
                f"Custom model ID {custom_id!r} collides with a built-in model."
            )

        if custom_id in custom_ids:
            raise LLMOrchestrationConfigError(
                f"Duplicate custom model ID: {custom_id!r}."
            )

        api_model_id = _require_string(
            raw_model.get("api_model_id"),
            "Custom model API model ID",
        )

        if api_model_id in custom_api_model_ids:
            raise LLMOrchestrationConfigError(
                f"Duplicate custom API model ID: {api_model_id!r}."
            )

        raw_label = raw_model.get("label")
        label = (
            raw_label.strip()
            if isinstance(raw_label, str) and raw_label.strip()
            else api_model_id
        )

        profile_basis_model_id = raw_model.get("profile_basis_model_id")

        if profile_basis_model_id is not None:
            if not isinstance(profile_basis_model_id, str):
                raise LLMOrchestrationConfigError(
                    "Custom model profile basis must be a built-in model ID "
                    "or null."
                )

            if profile_basis_model_id not in built_in_models:
                raise LLMOrchestrationConfigError(
                    "Custom model profile basis must belong to the selected "
                    "provider and transport."
                )

        custom_models.append(
            {
                "id": custom_id,
                "label": label,
                "api_model_id": api_model_id,
                "profile_basis_model_id": profile_basis_model_id,
            }
        )

        custom_ids.add(custom_id)
        custom_api_model_ids.add(api_model_id)

    raw_enabled_model_ids = payload.get("enabled_model_ids", [])

    if not isinstance(raw_enabled_model_ids, list):
        raise LLMOrchestrationConfigError(
            "enabled_model_ids must be a list."
        )

    valid_model_ids = set(built_in_models) | custom_ids
    enabled_model_ids = []

    for model_id in raw_enabled_model_ids:
        if not isinstance(model_id, str):
            raise LLMOrchestrationConfigError(
                "Each enabled model ID must be a string."
            )

        if model_id not in valid_model_ids:
            raise LLMOrchestrationConfigError(
                f"Enabled model {model_id!r} is not valid for "
                f"{provider_id}/{transport_id}."
            )

        if model_id not in enabled_model_ids:
            enabled_model_ids.append(model_id)

    return {
        "name": name,
        "provider_id": provider_id,
        "transport_id": transport_id,
        "base_url": base_url or None,
        "auth": auth,
        "enabled_model_ids": enabled_model_ids,
        "custom_models": custom_models,
    }


def _assert_unique_connection_name(
    connections: list[dict],
    *,
    candidate_name: str,
    excluding_connection_id: str | None = None,
) -> None:
    candidate_key = candidate_name.casefold()

    for connection in connections:
        if connection.get("id") == excluding_connection_id:
            continue

        existing_name = connection.get("name", "")
        if isinstance(existing_name, str) and existing_name.casefold() == candidate_key:
            raise LLMOrchestrationConfigError(
                f"A connection named {candidate_name!r} already exists."
            )

LANE_NAMES = (
    "default",
    "heavy",
    "utility",
)


def _normalize_lane(
    lane_name: str,
    raw_lane: object,
    *,
    connections: list[dict],
) -> dict | None:
    """
    A lane is either unassigned (None) or a valid connection + enabled-model
    reference. The model ID is connection-scoped, so the pair is canonical.
    """
    if raw_lane is None:
        return None

    if not isinstance(raw_lane, dict):
        raise LLMOrchestrationConfigError(
            f"Lane {lane_name!r} must be an object or null."
        )

    connection_id = _require_string(
        raw_lane.get("connection_id"),
        f"{lane_name.title()} lane connection",
    )
    model_id = _require_string(
        raw_lane.get("model_id"),
        f"{lane_name.title()} lane model",
    )

    connection = next(
        (
            item
            for item in connections
            if item.get("id") == connection_id
        ),
        None,
    )

    if connection is None:
        raise LLMOrchestrationConfigError(
            f"Lane {lane_name!r} references an unknown connection."
        )

    enabled_model_ids = connection.get("enabled_model_ids", [])

    if model_id not in enabled_model_ids:
        raise LLMOrchestrationConfigError(
            f"Lane {lane_name!r} references a model that is not enabled "
            f"on connection {connection.get('name', connection_id)!r}."
        )

    return {
        "connection_id": connection_id,
        "model_id": model_id,
    }


def _normalize_lanes(
    raw_lanes: object,
    *,
    connections: list[dict],
) -> dict:
    if not isinstance(raw_lanes, dict):
        raise LLMOrchestrationConfigError(
            "lanes must be an object."
        )

    unknown_lane_names = set(raw_lanes) - set(LANE_NAMES)

    if unknown_lane_names:
        joined = ", ".join(sorted(unknown_lane_names))
        raise LLMOrchestrationConfigError(
            f"Unknown lane name(s): {joined}."
        )

    return {
        lane_name: _normalize_lane(
            lane_name,
            raw_lanes.get(lane_name),
            connections=connections,
        )
        for lane_name in LANE_NAMES
    }


def update_llm_lanes(payload: object) -> dict:
    """
    Replace the three explicit v1 lane assignments.

    The frontend sends all current lanes at once. That makes each save one
    coherent routing configuration rather than three unrelated mutations.
    """
    if not isinstance(payload, dict):
        raise LLMOrchestrationConfigError(
            "Lane payload must be an object."
        )

    orchestration = get_llm_orchestration()

    orchestration["lanes"] = _normalize_lanes(
        payload.get("lanes"),
        connections=orchestration["connections"],
    )

    _save_llm_orchestration(orchestration)

    return orchestration["lanes"]

def create_llm_connection(payload: object) -> dict:
    orchestration = get_llm_orchestration()
    connection = _normalize_connection(payload)

    _assert_unique_connection_name(
        orchestration["connections"],
        candidate_name=connection["name"],
    )

    connection["id"] = _new_connection_id()
    orchestration["connections"].append(connection)

    _save_llm_orchestration(orchestration)
    return connection


def update_llm_connection(connection_id: str, payload: object) -> dict:
    orchestration = get_llm_orchestration()

    for index, existing_connection in enumerate(orchestration["connections"]):
        if existing_connection.get("id") != connection_id:
            continue

        updated_connection = _normalize_connection(
            payload,
            existing_connection=existing_connection,
        )
        updated_connection["id"] = connection_id

        _assert_unique_connection_name(
            orchestration["connections"],
            candidate_name=updated_connection["name"],
            excluding_connection_id=connection_id,
        )

        orchestration["connections"][index] = updated_connection

        # Do not let a connection edit quietly strand a lane by disabling or
        # removing the model it currently points at.
        orchestration["lanes"] = _normalize_lanes(
            orchestration["lanes"],
            connections=orchestration["connections"],
        )

        _save_llm_orchestration(orchestration)

        return updated_connection

    raise LLMConnectionNotFoundError(connection_id)


def delete_llm_connection(connection_id: str) -> None:
    orchestration = get_llm_orchestration()

    lane_references = [
        lane_name
        for lane_name, lane in orchestration["lanes"].items()
        if isinstance(lane, dict)
        and lane.get("connection_id") == connection_id
    ]

    if lane_references:
        joined_lanes = ", ".join(lane_references)
        raise LLMOrchestrationConfigError(
            "Cannot delete this connection because it is assigned to: "
            f"{joined_lanes}."
        )

    remaining_connections = [
        connection
        for connection in orchestration["connections"]
        if connection.get("id") != connection_id
    ]

    if len(remaining_connections) == len(orchestration["connections"]):
        raise LLMConnectionNotFoundError(connection_id)

    orchestration["connections"] = remaining_connections
    _save_llm_orchestration(orchestration)