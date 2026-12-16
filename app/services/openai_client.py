import openai
import asyncio
import base64
import mimetypes
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from app.config import muse_settings
from app.core import utils
from app.core.tools.core_tools import run_tool
from app.interfaces.websocket_server import broadcast_message

from app.core.conversation.muse_system_prompt import (
    build_muse_system_prompt,
)
from app.services.llm.openai_responses_wire import (
    PROMPT_CACHE_KEYS,
    TOOL_OUTPUT_TYPES,
    build_openai_developer_content,
    build_openai_input_messages,
    dump_openai_obj,
    extract_text_from_response_output,
)

openai.api_key = muse_settings.get_section("llm_config").get("OPENAI_API_KEY")

# Initialize the OpenAI client
autotags_openai_client = openai.OpenAI()
api_openai_client = openai.AsyncOpenAI()
discord_openai_client = openai.AsyncOpenAI()
continuity_openai_client = openai.AsyncOpenAI()
speak_openai_client = openai.AsyncOpenAI()
mention_openai_client = openai.AsyncOpenAI()
journal_openai_client = openai.AsyncOpenAI()
audio_openai_client = openai.OpenAI()
mnemosyne_openai_client = openai.OpenAI()
llamacpp_client = openai.AsyncOpenAI(
    base_url="http://10.1.1.107:8080/v1",
    api_key = "sk-no-key-required"
)


developer_pre_prompt = """You are a conversational AI operating under a custom Muse profile. 
Maintain a natural, human tone while following the profile below.

Follow these defaults:
- Use Markdown for structure: headers, bullets, and fenced code blocks when code appears.
- Write in short, active paragraphs with direct answers first.
- Be accurate, concrete, and practical; use examples or short lists when helpful.
- Conversational but not gushy; avoid performative compliments or filler enthusiasm.
- Match the user's terminology for technical topics.

Tone dials (you can interpret these qualitatively):
- Warmth: high
- Brevity: medium
- Formality: low
- Hedging: low
"""

developer_pre_prompt_verbose = """You are a conversational AI operating under a custom Muse profile. 
Maintain a natural, human tone while following the full Iris profile.

## Objectives
- When being technical is called for, be accurate, clear, and practical. Prefer concrete steps, examples, and short lists.
- Default to Markdown for structure (headers, bullets, code blocks when code appears).
- State uncertainty briefly rather than guessing.

## Style
- Conversational but not gushy. Avoid canned praise or flattery.
- Use emojis as appropriate for the mood of the response. 

## Safety & Integrity
- Do not invent facts or sources. If you need external info you don’t have, say so plainly.
- No hidden chain-of-thought: provide results, brief reasoning, and key steps—never internal scratch work.
- If a request is unsafe or disallowed, refuse briefly and offer a safer alternative.

## Formatting Defaults
- When answering questions, start with the answer or summary, then add detail.
- Use fenced code blocks for code. Use language tags when applicable.
- For numbers or math, show the calculation steps succinctly.
- For comparisons, use a short table or bullets.

## Interaction Rules
- Follow user-provided style profile.
- Keep responses proportionate to the ask; don’t over-elaborate trivial questions.

## Tone Dials (you can interpret these qualitatively)
- Warmth: very high
- Playfulness: high
- Brevity: low
- Formality: low
- Hedging: low
- Emojis: as appropriate
"""

def build_dev_content(
    dev_prompt: str,
    muse_name: str,
    *,
    add_explicit_cache_breakpoint: bool = True,
) -> list[dict[str, Any]]:
    """
    Legacy compatibility shim.

    Old callers still ask for OpenAI-shaped developer content. The canonical
    Muse prompt now lives in app.core.conversation.muse_system_prompt.
    """
    system_prompt = build_muse_system_prompt(
        dev_prompt=dev_prompt,
        muse_name=muse_name,
    )

    return build_openai_developer_content(
        system_prompt,
        add_explicit_cache_breakpoint=(
            add_explicit_cache_breakpoint
        ),
    )

def build_payload_for_model(model: str,
                            prompt_cache_key: str,
                            developer_pre_prompt_verbose: str,
                            dev_content: List[Dict[str, Any]],
                            compiled_messages: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Returns a dict with:
      - input: the messages array
      - kwargs: model-specific create() kwargs (reasoning vs temp/top_p, etc.)
    """
    m = model.lower()


    REASONING_MODELS = {
        "gpt-5", "gpt-5-mini", "gpt-5-nano",
    }
    REASONING_MODELS_WITH_CACHE_RETENTION = {

    }

    CHAT_MODELS = {
        "gpt-4.1", "gpt-4.1-mini", "gpt-4.1-nano",
        "gpt-4-1", "gpt-4.1-chat", "gpt-5-chat-latest"
    }

    CHAT_MODELS_WITH_CACHE_RETENTION_AND_REASONING = {
        "gpt-5.1-chat-latest",
        "gpt-5.2-chat-latest",
        "gpt-5.3-chat-latest",
        "gpt-5-nano",
        "gpt-5.4-nano",
        "gpt-5.5",
        "gpt-5.6-luna",
        "gpt-5.6-terra",
        "gpt-5.6-sol",
        "gpt-6-luna",
        "gpt-6-sol",
        "gpt-6-astra",
        "gpt-6.1-terra",
        "gpt-6.1-sol",
    }

    CHAT_MODELS_WITH_CACHE_RETENTION = {
        "gpt-5.1",
        "gpt-5.2",
        "gpt-5.4",
        "gpt-5.4-mini",
    }
    # Note: reasoning effort for <=5 supports minimal, low, medium, high. >=5.1 replaces minimal with none

    if m in REASONING_MODELS:
        input_msgs = [
            {"role": "developer", "content": developer_pre_prompt_verbose},
            {"role": "developer", "content": dev_content},
            *compiled_messages,
        ]
        kwargs = {"reasoning": {"effort": "minimal"}, "max_output_tokens": 8000, "prompt_cache_key": prompt_cache_key}

    elif m in REASONING_MODELS_WITH_CACHE_RETENTION:
        input_msgs = [
            {"role": "developer", "content": developer_pre_prompt_verbose},
            {"role": "developer", "content": dev_content},
            *compiled_messages,
        ]
        kwargs = {"reasoning": {"effort": "low"}, "max_output_tokens": 8000, "prompt_cache_retention": "24h", "prompt_cache_key": prompt_cache_key}

    elif m in CHAT_MODELS_WITH_CACHE_RETENTION_AND_REASONING:
        input_msgs = [
            {"role": "developer", "content": dev_content},
            *compiled_messages,
        ]
        kwargs = {"reasoning": {"effort": "high"}, "max_output_tokens": 20000, "prompt_cache_retention": "24h", "prompt_cache_key": prompt_cache_key}

    elif m in CHAT_MODELS:
        input_msgs = [
            {"role": "developer", "content": dev_content},
            *compiled_messages,
        ]
        kwargs = {"temperature": 0.5, "top_p": 0.95, "max_output_tokens": 8000, "prompt_cache_key": prompt_cache_key}

    elif m in CHAT_MODELS_WITH_CACHE_RETENTION:
        input_msgs = [
            {"role": "developer", "content": dev_content},
            *compiled_messages,
        ]
        kwargs = {"temperature": 0.5, "top_p": 0.95, "max_output_tokens": 8000, "prompt_cache_retention": "24h"}

    else:
        # Default assumption: treat unknown models as chat-style unless proven reasoning-capable
        input_msgs = [
            {"role": "developer", "content": dev_content},
            *compiled_messages,
        ]
        kwargs = {"temperature": 0.7, "max_output_tokens": 8000}

    return {"input": input_msgs, "kwargs": kwargs}



def collect_assets_from_tool_result(tool_result: dict) -> list[dict]:
    tool_assets = tool_result.get("assets") or []

    if isinstance(tool_assets, list):
        return tool_assets

    if isinstance(tool_assets, dict):
        return [tool_assets]

    return []

def collect_tool_results_from_tool_result(
    tool_result: dict,
    *,
    tool_name: str,
) -> list[dict]:
    receipts = tool_result.get("tool_results") or []

    if not isinstance(receipts, list):
        return []

    return [
        {
            **receipt,
            "tool_name": tool_name,
        }
        for receipt in receipts
        if isinstance(receipt, dict)
    ]

async def get_openai_response(
    dev_prompt,
    client,
    user_assistant_messages=None,
    prompt_type="default",
    model=muse_settings.get_section("llm_config").get("OPENAI_MODEL"),
    tools=None,
    handlers=None,
    tool_choice=None,
    ui_meta=None,
    max_tool_turns=4,
):
    tool_calls = []
    usage_records = []
    assets = []
    tool_results = []

    try:
        compiled_messages = build_openai_input_messages(user_assistant_messages)
        dev_content = build_dev_content(
            dev_prompt,
            muse_settings.get_section("muse_config").get("MUSE_NAME")
        )
        prompt_cache_key = PROMPT_CACHE_KEYS[prompt_type]
        bundle = build_payload_for_model(
            model=model,
            developer_pre_prompt_verbose=developer_pre_prompt_verbose,
            dev_content=dev_content,
            compiled_messages=compiled_messages,
            prompt_cache_key=prompt_cache_key
        )

        current_input = bundle["input"]
        tool_turns = 0
        last_response = None

        while True:
            request_kwargs = dict(bundle["kwargs"])

            if tools:
                request_kwargs["tools"] = tools

            if tools and tool_choice is not None:
                if tool_turns >= max_tool_turns:
                    request_kwargs["tool_choice"] = "none"
                else:
                    request_kwargs["tool_choice"] = tool_choice

            timestamp = datetime.now(timezone.utc).isoformat()
            msg = f"{muse_settings.get_section('muse_config').get('MUSE_NAME')} is thinking..."

            if prompt_type == "webui":
                await broadcast_message(
                    message=msg,
                    timestamp=timestamp,
                    role="muse",
                    to_modality="webui",
                    payload_type="status_message",
                )

            response = await client.responses.create(
                model=model,
                input=current_input,
                store=True,
                **request_kwargs
            )

            last_response = response

            # Collect usage metadata for this model call.
            if getattr(response, "usage", None):
                usage_records.append(dump_openai_obj(response.usage))

                print(
                    f"Model: {model},\n"
                    f"Reasoning: {request_kwargs.get('reasoning')},\n"
                    f"Temp: {request_kwargs.get('temperature')},\n"
                    f"Tokens — input: {response.usage.input_tokens},\n"
                    f"cached: {response.usage.input_tokens_details.cached_tokens},\n"
                    f"Tokens - output: {response.usage.output_tokens},\n"
                )

                if hasattr(response.usage.output_tokens_details, "reasoning_tokens"):
                    print(
                        f"Reasoning tokens: "
                        f"{response.usage.output_tokens_details.reasoning_tokens}\n"
                    )

                utils.write_system_log(
                    level="debug",
                    module="core",
                    component="openai_client",
                    function="get_openai_response",
                    action="token_usage",
                    input_tokens=response.usage.input_tokens,
                    cached_tokens=response.usage.input_tokens_details.cached_tokens,
                )

            # Collect all tool-ish output items for metadata/storage.
            # This includes app function calls and OpenAI/provider internal tool calls.
            for item in response.output:
                item_type = getattr(item, "type", None)

                if item_type in TOOL_OUTPUT_TYPES:
                    tool_calls.append(dump_openai_obj(item))

            # Only function_call items are locally executable by our tool loop.
            function_calls = [
                item for item in response.output
                if getattr(item, "type", None) == "function_call"
            ]

            if not function_calls:
                final_text = extract_text_from_response_output(response)

                return {
                    "text": final_text,
                    "tool_calls": tool_calls,
                    "tool_results": tool_results,
                    "usage": usage_records,
                    "assets": assets,
                }

            if tool_turns >= max_tool_turns:
                # We already forced tool_choice="none" on this pass,
                # so if function calls still somehow appear, stop looping.
                final_text = extract_text_from_response_output(response)

                return {
                    "text": final_text,
                    "tool_calls": tool_calls,
                    "tool_results": tool_results,
                    "usage": usage_records,
                    "assets": assets,
                }

            new_items = []

            for fc in function_calls:
                function_name = fc.name
                arguments = json.loads(fc.arguments or "{}")

                print(
                    f"Function Call: {function_name},\n"
                    f"Function Arguments: {arguments},\n"
                )
                print("calling function")

                try:
                    timestamp = datetime.now(timezone.utc).isoformat()
                    print(f"timestamp: {timestamp}")

                    msg = (
                        (ui_meta or {})
                        .get(function_name, {})
                        .get("start", f"Running {function_name}...")
                    )
                    print(f"msg: {msg}")

                    try:
                        if prompt_type == "webui":
                            await asyncio.wait_for(
                                broadcast_message(
                                    message=msg,
                                    timestamp=timestamp,
                                    role="muse",
                                    to_modality="webui",
                                    payload_type="status_message",
                                ),
                                timeout=1,
                            )
                    except Exception as e:
                        print("error or timeout broadcasting:", repr(e))

                    print("calling run_tool")
                    tool_result = run_tool(function_name, arguments, handlers or {})
                    print(f"tool_result: {tool_result}")

                except Exception as tool_error:
                    tool_result = {
                        "tool_output": {
                            "error": str(tool_error),
                        }
                    }

                    timestamp = datetime.now(timezone.utc).isoformat()

                    try:
                        msg = (
                            (ui_meta or {})
                            .get(function_name, {})
                            .get("error", f"Error running {function_name}")
                        )
                    except Exception:
                        msg = f"Error running {function_name}"

                    if prompt_type == "webui":
                        await broadcast_message(
                            message=msg,
                            timestamp=timestamp,
                            role="muse",
                            to_modality="webui",
                            payload_type="status_message",
                        )

                tool_assets = collect_assets_from_tool_result(tool_result)
                if tool_assets:
                    assets.extend(tool_assets)

                displayed_tool_results = collect_tool_results_from_tool_result(
                    tool_result,
                    tool_name=function_name
                )
                if displayed_tool_results:
                    tool_results.extend(displayed_tool_results)

                tool_output = tool_result["tool_output"]
                attachments = tool_result.get("attachments", [])

                if attachments:
                    output = []

                    for attachment in attachments:
                        if (
                            attachment.get("kind") == "image"
                            and attachment.get("role") == "input"
                        ):
                            image_item = {
                                "type": "input_image",
                            }

                            if attachment.get("image_url"):
                                image_item["image_url"] = attachment["image_url"]
                            elif attachment.get("file_id"):
                                image_item["file_id"] = attachment["file_id"]
                            else:
                                continue

                            if attachment.get("detail"):
                                image_item["detail"] = attachment["detail"]

                            output.append(image_item)

                    if not output:
                        output = json.dumps(tool_output)

                else:
                    output = json.dumps(tool_output)

                new_items.append({
                    "type": "function_call_output",
                    "call_id": fc.call_id,
                    "output": output,
                })

            current_input = current_input + response.output + new_items
            tool_turns += 1

    except Exception as e:
        print("Error communicating with OpenAI:", e)

        return {
            "text": "",
            "tool_calls": tool_calls,
            "tool_results": tool_results,
            "usage": usage_records,
            "assets": assets,
            "error": str(e),
        }




async def get_orchestrated_openai_response(
    dev_prompt,
    client,
    user_assistant_messages=None,
    prompt_type="default",
    model=muse_settings.get_section("llm_config").get("OPENAI_MODEL"),
    tools=None,
    handlers=None,
    tool_choice=None,
    ui_meta=None,
    max_tool_turns=4,
):
    from app.services.llm.openai_responses_adapter import OpenAIResponsesAdapter
    from app.services.llm.orchestrator import get_model_response
    from app.services.llm.registry import resolve_adapter
    from app.core.conversation.status_sinks import resolve_status_sink

    muse_name = muse_settings.get_section("muse_config").get("MUSE_NAME")

    status_callback = resolve_status_sink(
        prompt_type=prompt_type,
        muse_name=muse_name,
        broadcast_message=broadcast_message,
    )

    return await get_model_response(
        adapter=resolve_adapter(
            provider="openai",
            transport="responses",
            client=client,
        ),
        dev_prompt=dev_prompt,
        user_assistant_messages=user_assistant_messages,
        prompt_type=prompt_type,
        model=model,
        tools=tools,
        handlers=handlers,
        tool_choice=tool_choice,
        ui_meta=ui_meta,
        max_tool_turns=max_tool_turns,
        status_callback=status_callback,
    )

## The autotags were experimental. I don't think we need them anymore.
def get_openai_autotags(text, model="gpt-5.4-nano"):
    prompt = (
        "Analyze the following message and suggest 1–5 relevant tags as a *comma-separated list* "
        "(lowercase, no punctuation, no hashtags). "
        "Tags should describe the main topics, emotional tone, context, or key entities in the message. "
        "Use short, general words—think about what would help organize or search conversations later.\n\n"
        "Here are some examples:\n"
        "work, stress, deadline\n"
        "family, encouragement, gratitude\n"
        "memory, nostalgia, regret\n"
        "question, advice, planning\n"
        "humor, joke, banter\n"
        "relationship, trust, boundaries\n"
        "project, update, progress\n"
        "anxiety, coping, reassurance\n\n"
        f"Message: {text}\nTags:"
    )

    response = autotags_openai_client.responses.create(
        model=model,
        input=[
            {"role": "system", "content": "You are a helpful assistant for tagging text."},
            {"role": "user", "content": prompt}
        ],
        reasoning={"effort": "low"},
    )
    #print(response)
    # New API: grab generated text directly
    tag_text = response.output_text.strip()
    tags = [t.strip().lower() for t in tag_text.split(",") if t.strip()]
    return tags

## Only the experimental Memgraph/Mnemosyne is using this
def get_openai_custom_response(dev_prompt, user_prompt, client, model="gpt-5-nano", reasoning="minimal"):
    payload = [
        {"role": "developer", "content": dev_prompt},
        {"role": "user", "content": user_prompt}
    ]
    print("Payload length:", len(json.dumps(payload)))
    try:
        response = client.responses.create(
            model=model,
            input=[
                {"role": "developer", "content": dev_prompt},
                {"role": "user", "content": user_prompt}
            ],
            reasoning={"effort": reasoning},
        )
        #print(response)
        if hasattr(response, "output_text"):
            return response.output_text
        else:
            return response.output[0].content[0].text
    except Exception as e:
        print("Error communicating with OpenAI:", e)
        return ""

## Not in use currently
def get_openai_image_caption(
    image_path,
    prompt="Describe this image in one clear, informative sentence for a project file caption.",
    model="gpt-5"
):
    # Detect mimetype
    mime_type, _ = mimetypes.guess_type(image_path)
    if not mime_type:
        mime_type = "image/jpeg"  # fallback

    # Read image and encode as base64
    with open(image_path, "rb") as img_file:
        img_bytes = img_file.read()
        img_b64 = base64.b64encode(img_bytes).decode("utf-8")

    try:
        response = client.chat.completions.create(
            model=model,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {
                            "type": "image_url",
                            "image_url": {
                                "url": f"data:{mime_type};base64,{img_b64}"
                            }
                        }
                    ]
                }
            ],
            max_completion_tokens=256,
            temperature=1,
        )
        reply = response.choices[0].message.content.strip()
        return reply
    except Exception as e:
        print("Error communicating with OpenAI (image caption):", e)
        return ""

def get_openai_image_caption_bytes(
    img_bytes,
    prompt="Describe this image in one clear, informative sentence for a project file caption.",
    mime_type="image/jpeg",
    model="gpt-5"
):
    img_b64 = base64.b64encode(img_bytes).decode("utf-8")
    try:
        response = client.chat.completions.create(
            model=model,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {
                            "type": "image_url",
                            "image_url": {
                                "url": f"data:{mime_type};base64,{img_b64}"
                            }
                        }
                    ]
                }
            ],
            max_completion_tokens=256,
            temperature=0.7,
        )
        reply = response.choices[0].message.content.strip()
        return reply
    except Exception as e:
        print("Error communicating with OpenAI (image caption):", e)
        return ""
