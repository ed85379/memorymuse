# app/core/conversation/service.py
from fastapi import HTTPException
from fastapi.responses import JSONResponse
from bson import ObjectId
from datetime import datetime, timezone
from app.config import muse_settings
from app.core.utils import get_adaptive_top_k, strip_muse_private_blocks, strip_gm_notes
from app.core.states_core import set_active_project
from app.core.muse_responder import route_user_input
from app.core.prompt_profiles import (
    build_webui_prompt,
    build_scene_webui_prompt,
    build_discord_prompt,
    build_speaker_prompt,
    build_journal_migration_prompt,
)
from app.api.queues import broadcast_queue, log_queue
from app.interfaces.websocket_server import broadcast_message
from app.core.threads_core import get_thread_type
from app.databases.memory_indexer import assign_message_id
from app.core.assets.assets_core import create_local_asset_from_base64, get_all_message_ids_for_assets, find_living_asset_by_id, asset_doc_to_ref
from app.core.games.game_service import apply_take_game_turn, GameIdConflictError


async def handle_conversation_turn(data: dict, client):
    ## Shared client fields
    user_input = data.get("prompt", "")
    source = data.get("source", "webui")
    to_modality = data.get("to_modality", source)
    prompt_type = data.get("prompt_type", "webui")
    mobile_ui = data.get("mobile_ui", False)

    ## Optional client fields
    user_timestamp = data.get("timestamp")
    injected_files = data.get("injected_files", [])
    injected_assets = data.get("injected_assets", [])
    ephemeral_files = data.get("ephemeral_files", [])

    active_game_id = data.get("active_game_id", "")
    turn_actions = data.get("turn_actions", [])
    game_panel_open = data.get("game_panel_open", False)

    auto_assign = data.get("auto_assign", False)
    blend_ratio = data.get("blend_ratio", 0.0)
    project_id = normalize_project_id(data.get("project_id"))
    thread_id = data.get("thread_id")

    broadcast_user = data.get("broadcast_user", True)
    broadcast_muse = data.get("broadcast_muse", True)
    log_user = data.get("log_user", True)
    log_muse = data.get("log_muse", True)

    extended_history = muse_settings.get_section('muse_features').get('ENABLE_THREAD_EXTENDED_HISTORY')
    unsummarized_only = muse_settings.get_section('muse_features').get('HIDE_SUMMARIZED_THREAD_MESSAGES')

    if not user_input:
        return JSONResponse(status_code=400, content={"error": "No prompt provided."})

    ## File/context prep
    injected_file_ids = [ObjectId(fid) for fid in injected_files]

    injected_asset_ids = [aid for aid in injected_assets]
    message_ids_to_exclude = get_all_message_ids_for_assets(injected_asset_ids)

    num_injected_chunks = len(message_ids_to_exclude)
    num_ephemeral_chunks = len(ephemeral_files)
    total_chunks = num_injected_chunks + num_ephemeral_chunks

    default_top_k = 10 # Move this to an advanced setting
    min_top_k = 3 # Move this to an advanced setting
    final_top_k = get_adaptive_top_k(min_top_k, default_top_k, total_chunks)

    ## Optional UI/project state
    # We might want multiple states once we have a mobile app, or they can share.
    active_project_report = None
    if project_id:
        active_project_report = set_active_project(project_id=project_id)

    ## Thread/prompt resolution
    thread_type = None
    if thread_id:
        thread_type = get_thread_type_or_404(thread_id)

    # Converts thread-capable prompt types to scene when appropriate
    prompt_type = resolve_prompt_type(
        prompt_type=prompt_type,
        thread_id=thread_id,
        thread_type=thread_type,
    )



    user_msg = {
        "message": user_input,
        "timestamp": user_timestamp or datetime.now(timezone.utc).isoformat(),
        "role": "user",
        "source": source,
        "payload_type": "user_message",
    }

    user_message_id = assign_message_id(user_msg)
    user_msg["message_id"] = user_message_id

    if project_id and auto_assign:
        user_msg["project_id"] = project_id
    if thread_id:
        user_msg["thread_id"] = thread_id

    ## Ensure metadata exists before broadcasting/logging.
    user_msg.setdefault("metadata", {})

    # Run game turns
    ## Note: Should move the bulk of this into game_service.py
    applied_turn_results = []
    applied_turn_metadata = []
    for turn_action in turn_actions:
        if turn_action.get("action_type") != "take_game_turn":
            continue

        action_data = turn_action["action_data"]

        # Guard explicit game target against the room's active game.
        supplied_game_id = action_data.get("game_id")
        if supplied_game_id and active_game_id and supplied_game_id != active_game_id:
            raise GameIdConflictError("Game action targets a different active game.")

        result = apply_take_game_turn(
            game_id=active_game_id or supplied_game_id,
            expected_revision=action_data["expected_revision"],
            action_data=action_data,
            actor_role="user",
        )
        applied_turn_results.append(result)
        #applied_turn_metadata.append(build_turn_action_metadata(result))
        applied_turn_metadata.append(result["message_metadata"])

    user_msg.setdefault("metadata", {})

    if applied_turn_metadata:
        user_msg["metadata"]["turn_actions"] = applied_turn_metadata

    asset_refs = []

    # 1. Newly dropped / ephemeral chat files: ingest, then reference.
    for index, file_obj in enumerate(ephemeral_files or []):
        name = file_obj.get("name") or "untitled"
        mimetype = file_obj.get("type") or "application/octet-stream"

        asset_doc = create_local_asset_from_base64(
            asset_id=file_obj.get("asset_id"),
            data=file_obj.get("data") or "",
            filename=name,
            mimetype=mimetype,
            source_type="chat_upload",
            project_ids=[project_id] if project_id else None,
            provenance={
                "source_type": "chat_upload",
                "original_filename": name,
                "uploaded_via": source,
                "ingested_at": datetime.now(timezone.utc).isoformat(),
                "origin_message_id": user_message_id,
            },
            lifecycle={
                "permanent": False,
            },
        )

        asset_refs.append(
            asset_doc_to_ref(
                asset_doc,
                role=file_obj.get("role") or "attachment",
                display=file_obj.get("display"),
                order=file_obj.get("order", index),
            )
        )

    # 2. Existing deliberately injected assets: resolve, then reference.
    injected_order_start = len(asset_refs)

    for offset, injected_asset in enumerate(injected_assets or []):
        # Adapt this depending on whether injected_assets is already a list
        # of IDs or small frontend objects like {"asset_id": "..."}.
        asset_id = (
            injected_asset.get("asset_id")
            if isinstance(injected_asset, dict)
            else injected_asset
        )

        if not asset_id:
            continue

        asset_doc = find_living_asset_by_id(asset_id)
        if not asset_doc:
            # Ideally this was already filtered earlier during injection
            # resolution, so this is just a harmless final guard.
            continue

        asset_refs.append(
            asset_doc_to_ref(
                asset_doc,
                role="injected_asset",
                order=injected_order_start + offset,
            )
        )

    if asset_refs:
        user_msg["metadata"]["assets"] = asset_refs

    timestamp_for_context = datetime.now(timezone.utc).isoformat()

    prompt_kwargs = {
        "source": source,
        "timestamp": timestamp_for_context,
        "message_ids_to_exclude": message_ids_to_exclude,
        "final_top_k": final_top_k,
        "ephemeral_files": ephemeral_files,
        "mobile_ui": mobile_ui,

        ## Only relevant when in project-capable prompt type with pre-uploaded files
        "injected_file_ids": injected_file_ids,
        "injected_asset_ids": injected_asset_ids,

        ## Only relevant when in a thread-capable prompt type
        "extended_history": extended_history,
        "unsummarized_only": unsummarized_only,

        ## Optional project/thread UI-ish states
        "thread_id": thread_id,
        "project_id": project_id,
        "blend_ratio": blend_ratio,
        "active_project_report": active_project_report,

        ## Optional game states
        "active_game_id": active_game_id,
        "applied_turn_results": applied_turn_results,
        "game_panel_open": game_panel_open,
    }

    dev_prompt, user_assistant_messages, tool_bundle = build_prompt_for_type(
        prompt_type=prompt_type,
        user_input=user_input,
        prompt_kwargs=prompt_kwargs,
    )

    if broadcast_user:
        await broadcast_queue.put(user_msg)

    ## The commands run by the muse may need this additional context, so we provide it here
    command_context = build_command_context(
        project_id=project_id,
        thread_id=thread_id,
        thread_type=thread_type,
        active_game_id=active_game_id,
        applied_turn_results=applied_turn_results,
    )
    #print(f"DEBUG: {user_assistant_messages}")
    result, final_text = await run_model_turns_with_optional_followup(
        dev_prompt=dev_prompt,
        user_assistant_messages=user_assistant_messages,
        client=client,
        prompt_type=prompt_type,
        tool_bundle=tool_bundle,
        command_context=command_context,
        to_modality=to_modality,
        lane_id="default",
    )


    if not final_text.strip():
        # Only commands were present; nothing to display
        return

    response_timestamp = datetime.now(timezone.utc).isoformat()

    command_metadata = merge_message_metadata_updates(result.cmd_results)

    muse_msg = {
        "message": final_text,
        "timestamp": response_timestamp,
        "role": "muse",
        "source": source,
        "to": to_modality,
        "metadata": {
            "usage": result.usage,
            "tool_calls": result.tool_calls,
            "tool_results": result.tool_results,
            "assets": result.assets,
            **command_metadata,
        },
    }

    muse_message_id = assign_message_id(muse_msg)
    muse_msg["message_id"] = muse_message_id

    if project_id and auto_assign:
        muse_msg["project_id"] = project_id
    if thread_id:
        muse_msg["thread_id"] = thread_id

    broadcast_text = apply_output_visibility_filters(final_text, to_modality)

    muse_broadcast_msg = muse_msg.copy()
    muse_broadcast_msg["message"] = broadcast_text

    if broadcast_muse:
        await broadcast_queue.put(muse_broadcast_msg)

    if log_user:
        await log_queue.put(user_msg)
    if log_muse:
        await log_queue.put(muse_msg)

    return {"response": broadcast_text}

def merge_turn_results(primary, secondary):
    primary.usage.extend(secondary.usage)
    primary.tool_calls.extend(secondary.tool_calls)
    primary.tool_results.extend(secondary.tool_results)
    primary.assets.extend(secondary.assets)
    primary.cmd_results.extend(secondary.cmd_results)

    for index, asset in enumerate(primary.assets):
        asset["order"] = index

    return primary

def normalize_project_id(project_id):
    if isinstance(project_id, str) and not project_id.strip():
        return None
    return project_id

def get_thread_type_or_404(thread_id=None):
    if not thread_id:
        return None
    thread_type = get_thread_type(thread_id)
    if thread_type is None:
        raise HTTPException(status_code=404, detail="Thread not found")
    return thread_type

def build_command_context(
    project_id,
    thread_id,
    thread_type,
    active_game_id,
    applied_turn_results=None,
):
    return {
        "project_id": project_id,
        "thread_id": thread_id,
        "thread_type": thread_type if thread_id else None,
        "active_game_id": active_game_id,
        "applied_turn_results": applied_turn_results or [],
    }

def resolve_prompt_type(prompt_type: str, thread_id=None, thread_type=None):
    if prompt_type == "webui" and thread_id and thread_type == "scene":
        return "scene"
    return prompt_type

def build_prompt_for_type(prompt_type: str, user_input: str, prompt_kwargs: dict):
    if prompt_type == "scene":
        return build_scene_webui_prompt(
            user_input,
            **prompt_kwargs,
        )

    if prompt_type == "webui":
        return build_webui_prompt(
            user_input,
            **prompt_kwargs,
        )

    if prompt_type == "speaker":
        return build_speaker_prompt(
            user_input,
            **prompt_kwargs,
        )

    if prompt_type == "discord":
        return build_discord_prompt(
            user_input,
            **prompt_kwargs,
        )

    if prompt_type == "journal_migration":
        return build_journal_migration_prompt(
            user_input,
            **prompt_kwargs,
        )

    raise ValueError(f"Unknown prompt_type: {prompt_type}")

async def run_isolated_model_turn(
    *,
    prompt_type: str,
    user_input: str,
    prompt_kwargs: dict,
    client,
):
    """
    Run a prompt profile without creating, broadcasting, or logging ordinary
    conversation messages.

    Intended for bounded worker jobs such as journal migration classification.
    The caller owns persistence of the final structured result.
    """
    dev_prompt, user_assistant_messages, tool_bundle = build_prompt_for_type(
        prompt_type=prompt_type,
        user_input=user_input,
        prompt_kwargs=prompt_kwargs,
    )

    if not isinstance(tool_bundle, dict):
        raise TypeError(
            "journal_migration prompt returned an invalid tool bundle: "
            f"{type(tool_bundle).__name__} ({tool_bundle!r})"
        )

    required_bundle_keys = {
        "tools",
        "tool_choice",
        "handlers",
        "ui_meta",
    }

    missing_bundle_keys = required_bundle_keys - set(tool_bundle)

    if missing_bundle_keys:
        raise ValueError(
            "journal_migration tool bundle is missing keys: "
            f"{sorted(missing_bundle_keys)}"
        )

    result = await run_conversation_model_turn(
        dev_prompt=dev_prompt,
        user_assistant_messages=user_assistant_messages,
        client=client,
        prompt_type=prompt_type,
        tool_bundle=tool_bundle,
        command_context={},
    )

    # Migration classification must be one bounded decision, not a normal
    # conversational continuation.
    if result.followup_turn:
        raise RuntimeError(
            "journal_migration unexpectedly requested a follow-up turn."
        )

    return result, (result.response_text or "").strip()

def merge_message_metadata_updates(cmd_results) -> dict:
    merged = {}

    for cmd_result in cmd_results or []:
        update = getattr(cmd_result, "message_metadata", None)
        if not update:
            continue

        for key, value in update.items():
            if isinstance(value, list):
                merged.setdefault(key, []).extend(value)
            else:
                merged[key] = value

    return merged

async def run_conversation_model_turn(
    *,
    dev_prompt,
    user_assistant_messages,
    client,
    prompt_type,
    tool_bundle,
    command_context,
    lane_id: str | None = None,
):
    return await route_user_input(
        dev_prompt=dev_prompt,
        user_assistant_messages=user_assistant_messages,
        client=client,
        prompt_type=prompt_type,
        tool_bundle=tool_bundle,
        command_context=command_context,
        lane_id=lane_id,
    )

async def run_model_turns_with_optional_followup(
    *,
    dev_prompt,
    user_assistant_messages,
    client,
    prompt_type,
    tool_bundle,
    command_context,
    to_modality,
    lane_id: str | None = None,
):
    result = await run_conversation_model_turn(
        dev_prompt=dev_prompt,
        user_assistant_messages=user_assistant_messages,
        client=client,
        prompt_type=prompt_type,
        tool_bundle=tool_bundle,
        command_context=command_context,
        lane_id=lane_id,
    )

    if not result.response_text.strip():
        return result, ""

    final_text = result.response_text

    if result.followup_turn:
        await broadcast_message(
            message=f"{muse_settings.get_section('muse_config').get('MUSE_NAME')} is adding to their response...",
            timestamp=datetime.now(timezone.utc).isoformat(),
            role="muse",
            to_modality=to_modality,
            payload_type="status_message",
        )

        user_assistant_messages.append(
            build_followup_turn_message(
                previous_response=result.response_text,
                followup_intent=result.followup_turn,
            )
        )

        followup_result = await run_conversation_model_turn(
            dev_prompt=dev_prompt,
            user_assistant_messages=user_assistant_messages,
            client=client,
            prompt_type=prompt_type,
            tool_bundle=tool_bundle,
            command_context=command_context,
            lane_id=lane_id,
        )

        if followup_result.response_text.strip():
            final_text += "\n\n***\n\n" + followup_result.response_text.strip()

        result = merge_turn_results(result, followup_result)

    return result, final_text

def build_followup_turn_message(previous_response: str, followup_intent: str):
    muse_name = muse_settings.get_section('muse_config').get('MUSE_NAME')

    text = (
        f"\n\n{muse_name} said:\n"
        f"{previous_response}\n\n"
        "This is a follow-up turn you chose to take after your previous response.\n"
        f"Your intent for this turn: {followup_intent}\n"
        "Treat this response as a continuation, correction, or completion of the previous response.\n"
        "Do not repeat the previous response unless necessary for a brief correction.\n"
        "Do not use  again in this response."
    )

    return {
        "role": "user", # As part of NoAss philosophy, sending the messages back to the model as 'assistant', flattens the responses.
        "text": text,
    }

PRIVATE_BLOCK_CAPABLE_MODALITIES = {"webui", "mobileui"}

def modality_can_show_private_blocks(to_modality: str) -> bool:
    return to_modality in PRIVATE_BLOCK_CAPABLE_MODALITIES


def thought_view_enabled() -> bool:
    return (
        muse_settings.get_section("muse_features") or {}
    ).get("ENABLE_THOUGHT_VIEW", True)


def gm_view_enabled() -> bool:
    return (
        muse_settings.get_section("muse_features") or {}
    ).get("ENABLE_GM_VIEW", False)


def apply_output_visibility_filters(text: str, to_modality: str) -> str:
    broadcast_text = text

    show_private_blocks = (
        modality_can_show_private_blocks(to_modality)
        and thought_view_enabled()
    )

    if not show_private_blocks:
        broadcast_text = strip_muse_private_blocks(broadcast_text)

    if not gm_view_enabled():
        broadcast_text = strip_gm_notes(broadcast_text)

    return broadcast_text
