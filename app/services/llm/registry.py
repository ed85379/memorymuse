from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable

from app.services.llm.openai_responses_adapter import OpenAIResponsesAdapter
from app.services.llm.openai_responses_profiles import (
    get_openai_responses_catalog_models,
)


@dataclass(frozen=True)
class LLMTransportRegistration:
    """
    One provider + transport road that MemoryMuse genuinely knows how to use.

    This is intentionally both:
    - the runtime adapter-registration source of truth; and
    - the UI-safe connection-catalog source of truth.

    A provider/transport combination should not appear in Settings until there
    is a real adapter behind it.
    """

    provider_id: str
    provider_label: str

    transport_id: str
    transport_label: str

    requires_base_url: bool
    auth_types: tuple[str, ...]

    adapter_factory: Callable[..., Any]
    models_factory: Callable[[], list[dict]]


def build_openai_responses_adapter(
    *,
    client,
    profile_basis_model: str | None = None,
):
    return OpenAIResponsesAdapter(
        client,
        profile_basis_model=profile_basis_model,
    )


LLM_TRANSPORT_REGISTRY = {
    ("openai", "responses"): LLMTransportRegistration(
        provider_id="openai",
        provider_label="OpenAI",
        transport_id="responses",
        transport_label="OpenAI Responses",
        requires_base_url=False,
        auth_types=("api_key",),
        adapter_factory=build_openai_responses_adapter,
        models_factory=get_openai_responses_catalog_models,
    ),
}


# Keep this compatibility export around in case anything outside this file is
# already importing it. New code should prefer resolve_adapter().
ADAPTER_FACTORIES = {
    key: registration.adapter_factory
    for key, registration in LLM_TRANSPORT_REGISTRY.items()
}


def resolve_adapter(
    *,
    provider: str,
    transport: str,
    client,
    profile_basis_model: str | None = None,
):
    registration = LLM_TRANSPORT_REGISTRY.get((provider, transport))

    if registration is None:
        raise ValueError(
            f"Unsupported LLM provider/transport: {provider}/{transport}"
        )

    return registration.adapter_factory(
        client=client,
        profile_basis_model=profile_basis_model,
    )


def get_llm_connection_catalog() -> dict:
    """
    Return the UI-safe provider/transport/model inventory.

    This is deliberately code-owned. It says what the installed runtime can
    actually resolve today, not every provider we might someday support.
    """
    providers_by_id: dict[str, dict] = {}

    for registration in LLM_TRANSPORT_REGISTRY.values():
        provider = providers_by_id.setdefault(
            registration.provider_id,
            {
                "id": registration.provider_id,
                "label": registration.provider_label,
                "requires_base_url": registration.requires_base_url,
                "transports": [],
            },
        )

        provider["transports"].append(
            {
                "id": registration.transport_id,
                "label": registration.transport_label,
                "auth_types": list(registration.auth_types),
                "models": registration.models_factory(),
            }
        )

    return {
        "providers": list(providers_by_id.values()),
    }


def get_llm_transport_catalog_entry(
    *,
    provider_id: str,
    transport_id: str,
) -> dict | None:
    """
    Find one UI-safe transport catalog entry for validation and configuration.
    """
    catalog = get_llm_connection_catalog()

    for provider in catalog["providers"]:
        if provider["id"] != provider_id:
            continue

        for transport in provider["transports"]:
            if transport["id"] == transport_id:
                return {
                    "provider": provider,
                    "transport": transport,
                }

    return None