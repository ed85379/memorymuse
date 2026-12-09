"use client";

import { useMemo, useState } from "react";
import {
  Clapperboard,
  LoaderCircle,
  Plus,
  Split,
  X,
} from "lucide-react";

function getThreadId(thread) {
  return thread?.thread_id ?? thread?.id ?? "";
}

function ThreadTypeIcon({ thread, className = "" }) {
  const Icon = thread?.type === "scene"
    ? Clapperboard
    : Split;

  return <Icon className={className} />;
}

export default function MobileThreadManager({
  open,
  onClose,

  threads,
  threadsLoading,
  threadsError,
  activeThreadId,

  onOpenThread,
  onCreateThread,
  onManageThread,
}) {
  const [createPanelOpen, setCreatePanelOpen] =
    useState(false);

  const [newThreadTitle, setNewThreadTitle] =
    useState("");

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const activeThreads = useMemo(
    () =>
      [...threads]
        .filter((thread) => !thread.is_archived)
        .sort((a, b) =>
          (a.title || "").localeCompare(
            b.title || ""
          )
        ),
    [threads]
  );

  async function handleCreate(type) {
    if (creating) {
      return;
    }

    setCreating(true);
    setCreateError("");

    try {
      const created = await onCreateThread({
        title: newThreadTitle,
        type,
      });

      if (!created) {
        setCreateError(
          "The new room could not be created. Please try again."
        );
        return;
      }

      setNewThreadTitle("");
      setCreatePanelOpen(false);
      onClose();
    } catch (error) {
      console.error("Failed to create mobile thread:", error);

      setCreateError(
        error.message ||
          "The new room could not be created. Please try again."
      );
    } finally {
      setCreating(false);
    }
  }

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-end bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mobile-thread-manager-title"
    >
      <section className="flex max-h-[88dvh] w-full flex-col rounded-t-2xl border border-neutral-700 bg-neutral-950 shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-neutral-800 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <Split className="h-5 w-5 shrink-0 text-purple-300" />

            <div className="min-w-0">
              <h2
                id="mobile-thread-manager-title"
                className="truncate text-base font-semibold text-purple-100"
              >
                Thread Manager
              </h2>

              <p className="mt-0.5 text-xs text-neutral-500">
                Threads and scenes are rooms, not project children.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-700 text-neutral-400 transition hover:border-neutral-500 hover:text-neutral-100"
            aria-label="Close Thread Manager"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="border-b border-neutral-800 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-medium text-neutral-200">
                Create a room
              </div>

              <button
                type="button"
                onClick={() => {
                  setCreatePanelOpen((previous) => !previous);
                  setCreateError("");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/60 px-3 py-2 text-sm font-medium text-purple-200 transition hover:bg-purple-500/10"
                aria-expanded={createPanelOpen}
              >
                <Plus className="h-4 w-4" />
                Create
              </button>
            </div>

            {createPanelOpen && (
              <div className="mt-3 space-y-3 rounded-lg border border-neutral-800 bg-neutral-900/50 p-3">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-neutral-300">
                    Title <span className="text-neutral-500">(optional)</span>
                  </span>

                  <input
                    value={newThreadTitle}
                    onChange={(event) => {
                      setNewThreadTitle(event.target.value);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        setCreatePanelOpen(false);
                        setNewThreadTitle("");
                        setCreateError("");
                      }
                    }}
                    placeholder="A name for this room…"
                    disabled={creating}
                    className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2.5 text-sm text-neutral-100 outline-none placeholder:text-neutral-600 focus:border-purple-500 disabled:cursor-wait disabled:opacity-60"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void handleCreate("thread");
                    }}
                    disabled={creating}
                    className="flex items-center justify-center gap-2 rounded-lg border border-purple-500/60 px-3 py-2.5 text-sm font-medium text-purple-200 transition hover:bg-purple-500/10 disabled:cursor-wait disabled:opacity-60"
                  >
                    {creating ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                    ) : (
                      <Split className="h-4 w-4" />
                    )}
                    Thread
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      void handleCreate("scene");
                    }}
                    disabled={creating}
                    className="flex items-center justify-center gap-2 rounded-lg border border-purple-500/60 px-3 py-2.5 text-sm font-medium text-purple-200 transition hover:bg-purple-500/10 disabled:cursor-wait disabled:opacity-60"
                  >
                    {creating ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                    ) : (
                      <Clapperboard className="h-4 w-4" />
                    )}
                    Scene
                  </button>
                </div>

                {createError && (
                  <p className="text-xs text-red-300">
                    {createError}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="px-4 py-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-purple-300">
              Active rooms
            </div>

            {threadsLoading && (
              <div className="flex items-center gap-2 rounded-lg border border-neutral-800 px-3 py-4 text-sm text-neutral-500">
                <LoaderCircle className="h-4 w-4 animate-spin" />
                Loading threads…
              </div>
            )}

            {threadsError && (
              <div className="rounded-lg border border-red-500/30 bg-red-950/20 px-3 py-3 text-sm text-red-200">
                {threadsError}
              </div>
            )}

            {!threadsLoading &&
              !threadsError &&
              activeThreads.length === 0 && (
                <div className="rounded-lg border border-dashed border-neutral-700 px-3 py-4 text-sm text-neutral-500">
                  No active threads or scenes yet.
                </div>
              )}

            {!threadsLoading &&
              !threadsError &&
              activeThreads.length > 0 && (
                <div className="overflow-hidden rounded-lg border border-neutral-800">
                  {activeThreads.map((thread) => {
                    const threadId = getThreadId(thread);
                    const isOpenThread =
                      threadId === activeThreadId;

                    return (
                      <div
                        key={threadId}
                        className="flex items-center gap-3 border-b border-neutral-800 px-3 py-3 last:border-b-0"
                      >
                        <ThreadTypeIcon
                          thread={thread}
                          className="h-4 w-4 shrink-0 text-purple-300"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm text-neutral-100">
                            {thread.title || "Untitled thread"}
                          </div>

                          <div className="mt-0.5 text-xs text-neutral-500">
                            {thread.type === "scene"
                              ? "Scene"
                              : "Thread"}
                            {isOpenThread
                              ? " · currently open"
                              : ""}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onManageThread(threadId);
                            }}
                            className="rounded-lg border border-neutral-700 px-3 py-2 text-xs font-medium text-neutral-300 transition hover:border-purple-500 hover:bg-purple-500/10 hover:text-purple-100"
                          >
                            Setup
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              onOpenThread(threadId);
                              onClose();
                            }}
                            disabled={isOpenThread}
                            className="rounded-lg border border-purple-500/60 px-3 py-2 text-xs font-medium text-purple-200 transition hover:bg-purple-500/10 disabled:cursor-default disabled:border-neutral-700 disabled:text-neutral-500"
                          >
                            Open
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
          </div>
        </div>
      </section>
    </div>
  );
}