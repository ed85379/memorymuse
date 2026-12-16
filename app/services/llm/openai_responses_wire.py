from __future__ import annotations

from typing import Any


PROMPT_CACHE_KEYS = {
    "default": "iris_default_v1",
    "webui": "iris_webui_v1",
    "discord": "iris_discord_v1",
    "initiative": "iris_initiative_v1",
    "discovery": "iris_initiative_v1",
    "mention": "iris_mention_v1",
    "journal": "iris_journal_v1",
    "audio": "iris_audio_v1",
    "mnemosyne": "iris_mnemosyne_v1",
    "summarizer": "iris_summarizer_v1",
    "journal_migration": "iris_journal_migration_v1",
}


# These are provider output items that belong in MemoryMuse's persisted
# tool-call metadata. Native MCP catalog/call events are deliberately not
# included yet; they need their own bounded persistence/replay design.
TOOL_OUTPUT_TYPES = frozenset({
    "function_call",
    "web_search_call",
    "image_generation_call",
})


def build_openai_message_content(
    message: dict[str, Any],
    *,
    enable_explicit_cache_breakpoints: bool = False,
) -> list[dict[str, Any]]:
    content: list[dict[str, Any]] = []
    role = message.get("role")

    if message.get("text"):
        text_type = (
            "output_text"
            if role == "assistant"
            else "input_text"
        )

        text_item: dict[str, Any] = {
            "type": text_type,
            "text": message["text"],
        }

        if (
            enable_explicit_cache_breakpoints
            and text_type == "input_text"
            and message.get("cache_anchor")
        ):
            text_item["prompt_cache_breakpoint"] = {
                "mode": "explicit",
            }

        content.append(text_item)

    for attachment in message.get("attachments", []) or []:
        mime_type = (
            attachment.get("mime_type", "")
            or "application/octet-stream"
        )
        file_data = attachment.get("file_data")
        filename = attachment.get("filename", "file")

        if not file_data:
            continue

        if mime_type.startswith("image/"):
            content.append({
                "type": "input_image",
                "image_url": f"data:{mime_type};base64,{file_data}",
            })
        else:
            content.append({
                "type": "input_file",
                "filename": filename,
                "file_data": f"data:{mime_type};base64,{file_data}",
            })

    return content


def build_openai_input_messages(
    messages: list[dict[str, Any]],
    *,
    enable_explicit_cache_breakpoints: bool = False,
) -> list[dict[str, Any]]:
    compiled: list[dict[str, Any]] = []

    for message in messages:
        role = message.get("role")

        if not role:
            continue

        content = build_openai_message_content(
            message,
            enable_explicit_cache_breakpoints=(
                enable_explicit_cache_breakpoints
            ),
        )

        if not content:
            continue

        compiled.append({
            "role": role,
            "content": content,
        })

    return compiled


def build_openai_developer_content(
    system_prompt: str,
    *,
    add_explicit_cache_breakpoint: bool = False,
) -> list[dict[str, Any]]:
    """
    Serialize canonical Muse system-prompt text for OpenAI Responses.

    The cache marker belongs here because it is OpenAI Responses syntax,
    not part of MemoryMuse's canonical instruction text.
    """
    content_item: dict[str, Any] = {
        "type": "input_text",
        "text": system_prompt,
    }

    if add_explicit_cache_breakpoint:
        content_item["prompt_cache_breakpoint"] = {
            "mode": "explicit",
        }

    return [content_item]


def dump_openai_obj(obj: Any) -> Any:
    if obj is None:
        return None

    if hasattr(obj, "model_dump"):
        return obj.model_dump()

    if hasattr(obj, "to_dict"):
        return obj.to_dict()

    return obj


def extract_text_from_response_output(response: Any) -> str:
    final_text = ""

    for item in response.output:
        if getattr(item, "type", None) != "message":
            continue

        for content in getattr(item, "content", []) or []:
            text = getattr(content, "text", None)

            if text:
                final_text += text

    return final_text