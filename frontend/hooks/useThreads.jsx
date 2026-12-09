"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { updateThreadsState } from "@/utils/statesFunctions";

function getThreadId(thread) {
  return thread?.thread_id ?? thread?.id ?? "";
}

export function useThreads({
  initialThreadId = "",
  ready = false,
} = {}) {
  const [threads, setThreads] = useState([]);
  const [threadsLoading, setThreadsLoading] = useState(true);
  const [threadsError, setThreadsError] = useState(null);

  const [activeThreadId, setActiveThreadId] = useState("");

  const hasHydratedSelection = useRef(false);

  const fetchThreads = useCallback(async () => {
    setThreadsLoading(true);
    setThreadsError(null);

    try {
      const response = await fetch("/api/threads/");

      if (!response.ok) {
        throw new Error(
          `Failed to load threads: HTTP ${response.status}`
        );
      }

      const data = await response.json();

      const nextThreads = Array.isArray(data)
        ? data
        : Array.isArray(data.threads)
        ? data.threads
        : [];

      setThreads(nextThreads);

      return nextThreads;
    } catch (error) {
      console.error("Failed to load threads:", error);
      setThreadsError(error.message || "Failed to load threads.");
      setThreads([]);

      return [];
    } finally {
      setThreadsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchThreads();
  }, [fetchThreads]);

  // Match useProjects: hydrate once from persisted UI state,
  // then let this live mobile session own the selection.
  useEffect(() => {
    if (!ready || hasHydratedSelection.current) {
      return;
    }

    setActiveThreadId(initialThreadId || "");
    hasHydratedSelection.current = true;
  }, [initialThreadId, ready]);

  const activeThread = useMemo(
    () =>
      threads.find(
        (thread) => getThreadId(thread) === activeThreadId
      ) ?? null,
    [activeThreadId, threads]
  );

  const threadMap = useMemo(
    () => ({
      threads: Object.fromEntries(
        threads
          .map((thread) => [getThreadId(thread), thread])
          .filter(([threadId]) => Boolean(threadId))
      ),
    }),
    [threads]
  );

  const selectThread = useCallback((threadId) => {
    const nextThreadId = threadId || "";

    setActiveThreadId(nextThreadId);

    void updateThreadsState({
      open_thread_id: nextThreadId || null,
    });
  }, []);

  const clearThread = useCallback(() => {
    selectThread("");
  }, [selectThread]);

  return {
    threads,
    setThreads,
    threadsLoading,
    threadsError,
    fetchThreads,

    activeThreadId,
    activeThread,
    selectThread,
    clearThread,

    threadMap,
  };
}