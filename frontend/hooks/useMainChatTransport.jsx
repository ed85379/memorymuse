"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  assignMessageId,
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

  const submit = useCallback(async (submittedText) => {
    const message = submittedText ?? "";

    if (!message.trim() || thinking) {
      return;
    }

    const timestamp = toPythonIsoString();
    const role = "user";
    const source = "webui";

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
      metadata: {},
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

          injected_assets: [],
          ephemeral_files: [],

          source: "webui",
          prompt_type: "webui",

          // Request-scoped presentation hint only.
          mobile_ui: true,
        }),
      });

      if (!response.ok) {
        throw new Error(`Talk request failed: HTTP ${response.status}`);
      }
    } catch (error) {
      console.error("Failed to send mobile chat message:", error);
      setThinking(false);
      setStatus(["Message failed to send."]);
    }
  }, [autoAssign, blendRatio, projectId, threadId, thinking]);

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