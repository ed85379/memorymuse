from __future__ import annotations

from dataclasses import dataclass
from typing import Literal


CacheEra = Literal["legacy", "modern"]


@dataclass(frozen=True)
class OpenAIResponsesProfile:
    profile_id: str
    model_ids: frozenset[str]

    reasoning_effort: str
    max_output_tokens: int

    cache_era: CacheEra
    supports_explicit_cache_breakpoints: bool

    def build_request_kwargs(self, *, prompt_cache_key: str) -> dict:
        kwargs = {
            #"reasoning": {"effort": self.reasoning_effort},
            # Temporary debugging. Summary on.
            "reasoning": {"effort": self.reasoning_effort, "summary": "auto"},
            "max_output_tokens": self.max_output_tokens,
            "prompt_cache_key": prompt_cache_key,
        }

        if self.cache_era == "legacy":
            # GPT-5.5 and earlier cache contract.
            kwargs["prompt_cache_retention"] = "24h"

        elif self.cache_era == "modern":
            # GPT-5.6+ cache contract.
            #
            # Leave implicit enabled for now, while our explicit prompt-section
            # anchors create stable-prefix lookup/write points where useful.
            kwargs["prompt_cache_options"] = {
                "mode": "explicit",
                "ttl": "30m",
            }

        return kwargs


OPENAI_RESPONSES_5_5 = OpenAIResponsesProfile(
    profile_id="openai_responses_gpt_5_5",
    model_ids=frozenset({
        "gpt-5.5",
    }),
    reasoning_effort="medium",
    max_output_tokens=20_000,
    cache_era="legacy",
    supports_explicit_cache_breakpoints=False,
)


OPENAI_RESPONSES_5_6_PLUS = OpenAIResponsesProfile(
    profile_id="openai_responses_gpt_5_6_plus",
    model_ids=frozenset({
        "gpt-5.6",
        "gpt-5.6-luna",
        "gpt-5.6-terra",
        "gpt-5.6-sol",

        "gpt-6-astra",
        "gpt-6-luna",
        "gpt-6-sol",

        "gpt-6.1-luna",
        "gpt-6.1-terra",
        "gpt-6.1-sol",
    }),
    reasoning_effort="high",
    max_output_tokens=20_000,
    cache_era="modern",
    supports_explicit_cache_breakpoints=True,
)


OPENAI_RESPONSES_PROFILES = (
    OPENAI_RESPONSES_5_5,
    OPENAI_RESPONSES_5_6_PLUS,
)

_PROFILE_BY_MODEL = {
    model_id: profile
    for profile in OPENAI_RESPONSES_PROFILES
    for model_id in profile.model_ids
}


def resolve_openai_responses_profile(model: str) -> OpenAIResponsesProfile:
    normalized_model = model.lower()

    try:
        return _PROFILE_BY_MODEL[normalized_model]
    except KeyError as exc:
        raise ValueError(
            "No hard-coded OpenAI Responses profile exists for "
            f"model {model!r}."
        ) from exc

def _openai_model_label(model_id: str) -> str:
    parts = model_id.split("-")

    return " ".join(
        "GPT" if part == "gpt" else part.capitalize()
        for part in parts
    )


def get_openai_responses_catalog_models() -> list[dict]:
    """
    UI-safe model catalog derived from the same exact-model profile resolver
    used by the OpenAI Responses adapter.

    Catalog IDs are stable MemoryMuse IDs. `api_model_id` is the literal
    provider model name sent to OpenAI.
    """
    models = []

    for model_id in sorted(_PROFILE_BY_MODEL):
        profile = _PROFILE_BY_MODEL[model_id]

        models.append(
            {
                "id": f"openai.responses.{model_id}",
                "label": _openai_model_label(model_id),
                "api_model_id": model_id,
                "profile_id": profile.profile_id,
            }
        )

    return models