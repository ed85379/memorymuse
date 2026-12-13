"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  assignMessageId,
  fileToBase64,
  generateAssetId,
  inferAssetTypeFromMime,
  toPythonIsoString,
  trimMessages,
} from "@/utils/utils";

const ACTIVE_WINDOW_LIMIT = 10;
const SCROLLBACK_LIMIT = 30;

function windowLimitFor(existing) {
  return existing.length > ACTIVE_WINDOW_LIMIT
    ? SCROLLBACK_LIMIT
    : ACTIVE_WINDOW_LIMIT;
}

function upsertMessage(existing, incoming) {
  const index = existing.findIndex(
    (message) => message.message_id === incoming.message_id
  );

  if (index === -1) {
    return [...existing, incoming];
  }

  const next = [...existing];
  next[index] = {
    ...next[index],
    ...incoming,
  };

  return next;
}

function buildMainMessagesUrl(threadId = "") {
  const params = new URLSearchParams();

  params.set("limit", ACTIVE_WINDOW_LIMIT.toString());

  [
    "frontend",
    "webui",
    "reminder",
    "discovery",
    "initiative",
  ].forEach((source) => {
    params.append("sources", source);
  });

  if (threadId) {
    params.set("thread_id", threadId);
  }

  return `/api/messages?${params.toString()}`;
}

export function useMainChatTransport({
  projectId = "",
  threadId = "",
  autoAssign = true,
  blendRatio = 0.5,
} = {}) {
  const [messages, setMessages] = useState([]);
  const [threadMessages, setThreadMessages] = useState([]);
  const [connecting, setConnecting] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [status, setStatus] = useState([]);
  const [loadingInitialMessages, setLoadingInitialMessages] = useState(true);

  const wsRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const activeThreadIdRef = useRef(threadId);

  useEffect(() => {
    activeThreadIdRef.current = threadId;
  }, [threadId]);

  const loadMessages = useCallback(async (targetThreadId = "") => {
    setLoadingInitialMessages(true);

    try {
      const response = await fetch(
        buildMainMessagesUrl(targetThreadId)
      );

      if (!response.ok) {
        throw new Error(`Failed to load messages: HTTP ${response.status}`);
      }

      const data = await response.json();
      const nextMessages = trimMessages(
        data.messages || [],
        ACTIVE_WINDOW_LIMIT
      );

      if (targetThreadId) {
        setThreadMessages(nextMessages);
      } else {
        setMessages(nextMessages);
      }
    } catch (error) {
      console.error("Failed to load messages:", error);
      setStatus(["Could not load recent messages."]);
    } finally {
      setLoadingInitialMessages(false);
    }
  }, []);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    if (!threadId) {
      setThreadMessages([]);
      return;
    }

    void loadMessages(threadId);
  }, [threadId, loadMessages]);

  useEffect(() => {
    let cancelled = false;

    function connectWebSocket() {
      setConnecting(true);

      const protocol =
        window.location.protocol === "https:" ? "wss" : "ws";

      const ws = new WebSocket(
        `${protocol}://${window.location.host}/ws`
      );

      wsRef.current = ws;

      const register = () => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ listen_as: "webui" }));
          setConnecting(false);
          return;
        }

        if (!cancelled) {
          window.setTimeout(register, 50);
        }
      };

      register();

      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);

        if (
          data.type === "muse_message" ||
          data.type === "user_message"
        ) {
          const incoming = {
            role: data.role,
            text: data.message,
            message_id: data.message_id,
            timestamp: data.timestamp,
            project_id: data.project_id,
            thread_ids: data.thread_id ? [data.thread_id] : [],
            metadata: data.metadata,
          };

          setMessages((previous) =>
            trimMessages(
              upsertMessage(previous, incoming),
              windowLimitFor(previous)
            )
          );

          if (
            data.thread_id &&
            data.thread_id === activeThreadIdRef.current
          ) {
            setThreadMessages((previous) =>
              trimMessages(
                upsertMessage(previous, incoming),
                windowLimitFor(previous)
              )
            );
          }

          if (data.type === "muse_message") {
            setThinking(false);
            setStatus([]);
          }

          return;
        }

        if (data.type === "status_message") {
          setStatus((previous) => [...previous, data.message]);
        }
      };

      ws.onclose = () => {
        if (!cancelled) {
          setConnecting(true);
          reconnectTimeoutRef.current = window.setTimeout(
            connectWebSocket,
            1500
          );
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connectWebSocket();

    return () => {
      cancelled = true;

      if (wsRef.current) {
        wsRef.current.close();
      }

      if (reconnectTimeoutRef.current) {
        window.clearTimeout(reconnectTimeoutRef.current);
      }
    };
  }, []);

  const submit = useCallback(async (
    submittedText,
    {
      injectedAssets = [],
      ephemeralFiles = [],
      assetsById = {},
      onTurnSent,
    } = {}
  ) => {
    const message = submittedText ?? "";

    if (!message.trim() || thinking) {
      return;
    }

    const safeInjectedAssets = Array.isArray(injectedAssets)
      ? injectedAssets
      : [];

    const safeEphemeralFiles = Array.isArray(ephemeralFiles)
      ? ephemeralFiles
      : [];

    const timestamp = toPythonIsoString();
    const role = "user";
    const source = "webui";

    const ephemeralPayload = await Promise.all(
      safeEphemeralFiles.map(async (file, index) => ({
        asset_id: generateAssetId(),
        name: file.name,
        type: file.type,
        size: file.size,
        data: await fileToBase64(file.file),
        encoding: "base64",
        role: "attachment",
        display: "inline",
        order: index,
      }))
    );

    const optimisticEphemeralAssets = ephemeralPayload.map(
      (file, index) => ({
        asset_id: file.asset_id,
        asset_type: inferAssetTypeFromMime(file.type),
        mimetype: file.type,
        filename: file.name,
        display_name: file.name,
        size: file.size,
        role: "attachment",
        display: file.type?.startsWith("image/")
          ? "inline"
          : "download",
        order: index,
        source_type: "chat_upload",
        bytes_status: "pending",
      })
    );

    const optimisticInjectedAssets = safeInjectedAssets
      .map(({ id: assetId }, index) => {
        const asset = assetsById[assetId];

        if (!asset) {
          return null;
        }

        const mimetype =
          asset.mimetype ||
          asset.mime_type ||
          asset.type;

        const filename =
          asset.display_name ||
          asset.filename ||
          asset.name ||
          asset.original_filename ||
          assetId;

        return {
          asset_id: asset.asset_id || asset._id || assetId,
          asset_type:
            asset.asset_type ||
            inferAssetTypeFromMime(mimetype),
          mimetype,
          filename,
          display_name: asset.display_name || filename,
          size:
            asset.size ||
            asset.size_bytes ||
            asset.storage?.size,
          role: "attachment",
          display: mimetype?.startsWith("image/")
            ? "inline"
            : "download",
          order: ephemeralPayload.length + index,
          source_type: asset.source_type,
          bytes_status:
            asset.bytes_status ||
            asset.storage?.bytes_status ||
            "available",
          preview_url:
            asset.preview_url || asset.content_url,
        };
      })
      .filter(Boolean);

    const messageId = await assignMessageId({
      timestamp,
      role,
      source,
      message,
    });

    const optimisticMessage = {
      id: messageId,
      message_id: messageId,
      text: message,
      timestamp,
      role,
      source,
      project_id: autoAssign ? projectId : "",
      thread_ids: threadId ? [threadId] : [],
      metadata: {
        assets: [
          ...optimisticEphemeralAssets,
          ...optimisticInjectedAssets,
        ],
      },
    };

    setMessages((previous) =>
      trimMessages(
        [...previous, optimisticMessage],
        windowLimitFor(previous)
      )
    );

    if (threadId) {
      setThreadMessages((previous) =>
        trimMessages(
          [...previous, optimisticMessage],
          windowLimitFor(previous)
        )
      );
    }

    setThinking(true);
    setStatus(["Sending message..."]);

    try {
      const response = await fetch("/api/muse/talk", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: message,
          timestamp,
          message_id: messageId,

          project_id: projectId,
          thread_id: threadId || null,

          active_game_id: null,
          game_panel_open: false,
          turn_actions: [],

          auto_assign: autoAssign,
          blend_ratio: blendRatio,

          injected_assets: safeInjectedAssets.map(
            (asset) => asset.id
          ),
          ephemeral_files: ephemeralPayload,

          source: "webui",
          prompt_type: "webui",
          mobile_ui: true,
        }),
      });

      if (!response.ok) {
        throw new Error(
          `Talk request failed: HTTP ${response.status}`
        );
      }

      onTurnSent?.();
    } catch (error) {
      console.error(
        "Failed to send mobile chat message:",
        error
      );

      setThinking(false);
      setStatus(["Message failed to send."]);
    }
  }, [
    autoAssign,
    blendRatio,
    projectId,
    threadId,
    thinking,
  ]);

  return {
    messages,
    setMessages,
    threadMessages,
    setThreadMessages,

    connecting,
    thinking,
    status,
    loadingInitialMessages,

    submit,
  };
}