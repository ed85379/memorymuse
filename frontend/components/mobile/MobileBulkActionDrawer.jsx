"use client";

import { useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  LoaderCircle,
} from "lucide-react";

import { useFeatures } from "@/hooks/FeaturesContext";
import MobileBulkActionConfirm from "./MobileBulkActionConfirm";

const SYSTEM_TAGS = new Set([
  "private",
  "hidden",
  "deleted",
  "remembered",
  "project",
]);

function getProjectId(project) {
  return project?._id ?? project?.id ?? "";
}

function getThreadId(thread) {
  return thread?.thread_id ?? thread?.id ?? "";
}

function messageWord(count) {
  return count === 1 ? "message" : "messages";
}

function buildConfirmation(action, count) {
  const noun = `${count} ${messageWord(count)}`;

  switch (action) {
    case "highlight":
      return {
        action,
        title: `Mark ${noun} highlighted?`,
        description:
          "They will carry stronger memory weight and be more likely to be recalled by your muse.",
        confirmLabel: "Make highlighted",
      };

    case "unhighlight":
      return {
        action,
        title: `Mark ${noun} normal?`,
        description:
          "They will return to normal memory weight.",
        confirmLabel: "Make normal",
      };

    case "hide":
      return {
        action,
        title: `Mark ${noun} hidden?`,
        description:
          "They will be excluded from your muse’s ordinary memory context, but remain in History.",
        confirmLabel: "Make hidden",
      };

    case "unhide":
      return {
        action,
        title: `Mark ${noun} visible?`,
        description:
          "They will be available again to your muse’s ordinary memory context.",
        confirmLabel: "Make visible",
      };

    case "make_private":
      return {
        action,
        title: `Mark ${noun} private?`,
        description:
          "They will be excluded from public contexts, such as Discord.",
        confirmLabel: "Make private",
      };

    case "make_public":
      return {
        action,
        title: `Mark ${noun} public?`,
        description:
          "They will be eligible for public contexts, such as Discord.",
        confirmLabel: "Make public",
      };

    case "delete":
      return {
        action,
        title: `Mark ${noun} forgotten?`,
        description:
          "They will leave your muse’s ordinary memory and History views. You can restore them later from Forgotten Memories.",
        confirmLabel: "Make forgotten",
      };

    case "restore_for_memory":
      return {
        action,
        title: `Mark ${noun} remembered?`,
        description:
          "They will be undeleted and made visible again to your muse.",
        confirmLabel: "Make remembered",
      };

    default:
      return null;
  }
}

function SegmentedAction({
  label,
  options,
  disabled = false,
  onChoose,
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-medium text-neutral-400">
        {label}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {options.map((option) => (
          <button
            key={option.action}
            type="button"
            disabled={disabled}
            onClick={() => onChoose(option.action)}
            className="rounded-lg border border-purple-500/50 px-3 py-2.5 text-sm font-medium text-purple-100 transition hover:bg-purple-500/10 disabled:cursor-wait disabled:opacity-50"
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function MobileBulkActionDrawer({
  selectedCount,
  selectedMessages,
  projects,
  threads,
  actionBusy = false,
  actionError = "",
  onApplyAction,
  onCreateThreadAndAssign,
}) {
  const { adminConfig } = useFeatures();

  const enablePublic = Boolean(
    adminConfig?.mm_features?.ENABLE_PUBLIC_INTERFACES
  );

  const [expandedSection, setExpandedSection] =
    useState(null);

  const [activeOrganizeTool, setActiveOrganizeTool] =
    useState(null);

  const [pendingConfirmation, setPendingConfirmation] =
    useState(null);

  const [projectId, setProjectId] = useState("");
  const [newThreadTitle, setNewThreadTitle] = useState("");
  const [joinThreadId, setJoinThreadId] = useState("");
  const [threadIdsToRemove, setThreadIdsToRemove] =
    useState([]);

  const [tagInput, setTagInput] = useState("");
  const [tagsToRemove, setTagsToRemove] = useState([]);

  const activeProjects = useMemo(
    () => projects.filter((project) => !project.is_hidden),
    [projects]
  );

  const activeThreads = useMemo(
    () => threads.filter((thread) => !thread.is_archived),
    [threads]
  );

  const threadMembership = useMemo(() => {
    const counts = new Map();

    for (const message of selectedMessages) {
      for (const threadId of message.thread_ids || []) {
        counts.set(threadId, (counts.get(threadId) || 0) + 1);
      }
    }

    return activeThreads
      .map((thread) => {
        const threadId = getThreadId(thread);

        return {
          thread,
          threadId,
          count: counts.get(threadId) || 0,
        };
      })
      .filter((entry) => entry.count > 0);
  }, [activeThreads, selectedMessages]);

  const tagMembership = useMemo(() => {
    const counts = new Map();

    for (const message of selectedMessages) {
      for (const rawTag of message.user_tags || []) {
        const tag = String(rawTag).replace(/^#/, "");

        if (!tag || SYSTEM_TAGS.has(tag)) {
          continue;
        }

        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }

    return [...counts.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => a.tag.localeCompare(b.tag));
  }, [selectedMessages]);

  function toggleSection(sectionId) {
    setExpandedSection((current) =>
      current === sectionId ? null : sectionId
    );

    setActiveOrganizeTool(null);
  }

  function toggleOrganizeTool(tool) {
    setActiveOrganizeTool((current) =>
      current === tool ? null : tool
    );
  }

  function requestStateAction(action) {
    setPendingConfirmation(
      buildConfirmation(action, selectedCount)
    );
  }

  async function confirmStateAction() {
    if (!pendingConfirmation) {
      return;
    }

    const applied = await onApplyAction(
      pendingConfirmation.action
    );

    if (applied) {
      setPendingConfirmation(null);
    }
  }

  async function assignProject() {
    if (!projectId) {
      return;
    }

    const applied = await onApplyAction("set_project", {
      project_id: projectId,
    });

    if (applied) {
      setProjectId("");
    }
  }

  async function clearProject() {
    await onApplyAction("set_project", {
      project_id: null,
    });
  }

  async function createThreadAndAssign() {
    const created = await onCreateThreadAndAssign(
      newThreadTitle
    );

    if (created) {
      setNewThreadTitle("");
    }
  }

  async function addToThread() {
    if (!joinThreadId) {
      return;
    }

    const applied = await onApplyAction("add_threads", {
      thread_id: joinThreadId,
    });

    if (applied) {
      setJoinThreadId("");
    }
  }

  async function removeFromThreads() {
    if (!threadIdsToRemove.length) {
      return;
    }

    const applied = await onApplyAction(
      "remove_threads",
      {
        thread_id: threadIdsToRemove,
      }
    );

    if (applied) {
      setThreadIdsToRemove([]);
    }
  }

  async function addTags() {
    const tags = Array.from(
      new Set(
        tagInput
          .trim()
          .split(/[,\s]+/)
          .map((tag) => tag.replace(/^#/, ""))
          .filter(Boolean)
      )
    );

    if (!tags.length) {
      return;
    }

    const applied = await onApplyAction("add_tags", {
      tagsToAdd: tags,
    });

    if (applied) {
      setTagInput("");
    }
  }

  async function removeTags() {
    if (!tagsToRemove.length) {
      return;
    }

    const applied = await onApplyAction("remove_tags", {
      tagsToRemove,
    });

    if (applied) {
      setTagsToRemove([]);
    }
  }

  return (
    <section className="shrink-0 border-t border-neutral-800 bg-neutral-900/95">
      {pendingConfirmation ? (
        <MobileBulkActionConfirm
          confirmation={pendingConfirmation}
          busy={actionBusy}
          error={actionError}
          onCancel={() => {
            if (!actionBusy) {
              setPendingConfirmation(null);
            }
          }}
          onConfirm={() => {
            void confirmStateAction();
          }}
        />
      ) : (
        <>
          <div className="border-b border-neutral-800 px-4 py-2.5 text-xs text-neutral-500">
            Actions apply to {selectedCount} selected{" "}
            {messageWord(selectedCount)}.
          </div>

          <div className="border-b border-neutral-800">
            <button
              type="button"
              onClick={() => toggleSection("organize")}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-purple-100 transition hover:bg-neutral-800"
              aria-expanded={expandedSection === "organize"}
            >
              Organize

              {expandedSection === "organize" ? (
                <ChevronUp className="h-4 w-4 text-purple-300" />
              ) : (
                <ChevronDown className="h-4 w-4 text-neutral-500" />
              )}
            </button>

            {expandedSection === "organize" && (
              <div className="border-t border-neutral-800 px-4 py-4">
                <div className="grid grid-cols-3 gap-2">
                  {[
                    ["project", "Project"],
                    ["threads", "Threads"],
                    ["tags", "Tags"],
                  ].map(([tool, label]) => (
                    <button
                      key={tool}
                      type="button"
                      onClick={() => toggleOrganizeTool(tool)}
                      className={`rounded-lg border px-2 py-2 text-xs font-medium transition ${
                        activeOrganizeTool === tool
                          ? "border-purple-300 bg-purple-700 text-white"
                          : "border-neutral-700 text-neutral-300 hover:border-purple-500 hover:bg-purple-500/10 hover:text-purple-100"
                      }`}
                      aria-expanded={activeOrganizeTool === tool}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {activeOrganizeTool === "project" && (
                  <div className="mt-4 space-y-2">
                    <label className="block text-xs font-medium text-neutral-400">
                      Select project
                    </label>

                    <select
                      value={projectId}
                      onChange={(event) => {
                        setProjectId(event.target.value);
                      }}
                      disabled={actionBusy}
                      className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2.5 text-sm text-neutral-100 outline-none focus:border-purple-500 disabled:cursor-wait disabled:opacity-50"
                    >
                      <option value="">
                        Choose a project…
                      </option>

                      {activeProjects.map((project) => {
                        const id = getProjectId(project);

                        return (
                          <option key={id} value={id}>
                            {project.name}
                          </option>
                        );
                      })}
                    </select>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={!projectId || actionBusy}
                        onClick={() => {
                          void assignProject();
                        }}
                        className="rounded-lg border border-purple-500/60 px-3 py-2.5 text-sm font-medium text-purple-200 transition hover:bg-purple-500/10 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Assign
                      </button>

                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => {
                          void clearProject();
                        }}
                        className="rounded-lg border border-neutral-700 px-3 py-2.5 text-sm text-neutral-300 transition hover:border-red-400 hover:bg-red-500/10 hover:text-red-200 disabled:cursor-wait disabled:opacity-50"
                      >
                        Clear project
                      </button>
                    </div>
                  </div>
                )}

                {activeOrganizeTool === "threads" && (
                  <div className="mt-4 space-y-5">
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-neutral-400">
                        Create thread and assign
                      </div>

                      <div className="flex gap-2">
                        <input
                          value={newThreadTitle}
                          onChange={(event) => {
                            setNewThreadTitle(event.target.value);
                          }}
                          placeholder="Thread name (optional)"
                          disabled={actionBusy}
                          className="min-w-0 flex-1 rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2.5 text-sm text-neutral-100 outline-none placeholder:text-neutral-600 focus:border-purple-500 disabled:cursor-wait disabled:opacity-50"
                        />

                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => {
                            void createThreadAndAssign();
                          }}
                          className="rounded-lg bg-purple-700 px-3 py-2.5 text-sm font-medium text-white transition hover:bg-purple-600 disabled:cursor-wait disabled:opacity-60"
                        >
                          Create
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-neutral-800 pt-4">
                      <div className="text-xs font-medium text-neutral-400">
                        Add to existing thread
                      </div>

                      <div className="flex gap-2">
                        <select
                          value={joinThreadId}
                          onChange={(event) => {
                            setJoinThreadId(event.target.value);
                          }}
                          disabled={actionBusy}
                          className="min-w-0 flex-1 rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2.5 text-sm text-neutral-100 outline-none focus:border-purple-500 disabled:cursor-wait disabled:opacity-50"
                        >
                          <option value="">
                            Select a thread…
                          </option>

                          {activeThreads.map((thread) => {
                            const id = getThreadId(thread);

                            return (
                              <option key={id} value={id}>
                                {thread.title || "Untitled thread"}
                              </option>
                            );
                          })}
                        </select>

                        <button
                          type="button"
                          disabled={!joinThreadId || actionBusy}
                          onClick={() => {
                            void addToThread();
                          }}
                          className="rounded-lg border border-purple-500/60 px-3 py-2.5 text-sm font-medium text-purple-200 transition hover:bg-purple-500/10 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Add
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-neutral-800 pt-4">
                      <div className="text-xs font-medium text-neutral-400">
                        Remove from thread
                      </div>

                      {threadMembership.length === 0 ? (
                        <p className="text-xs text-neutral-500">
                          None of these selected messages belong to a thread.
                        </p>
                      ) : (
                        <>
                          <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-neutral-800 bg-neutral-950/50 p-2">
                            {threadMembership.map(
                              ({ thread, threadId, count }) => {
                                const checked =
                                  threadIdsToRemove.includes(
                                    threadId
                                  );

                                return (
                                  <button
                                    key={threadId}
                                    type="button"
                                    onClick={() => {
                                      setThreadIdsToRemove(
                                        (previous) =>
                                          checked
                                            ? previous.filter(
                                                (id) =>
                                                  id !== threadId
                                              )
                                            : [
                                                ...previous,
                                                threadId,
                                              ]
                                      );
                                    }}
                                    className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-sm transition hover:bg-neutral-800"
                                  >
                                    <span
                                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                                        checked
                                          ? "border-purple-200 bg-purple-600 text-white"
                                          : "border-neutral-600 text-transparent"
                                      }`}
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                    </span>

                                    <span className="min-w-0 flex-1 truncate text-neutral-200">
                                      {thread.title ||
                                        "Untitled thread"}
                                    </span>

                                    <span className="shrink-0 text-xs text-neutral-500">
                                      {count} of {selectedCount}
                                    </span>
                                  </button>
                                );
                              }
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={
                              !threadIdsToRemove.length ||
                              actionBusy
                            }
                            onClick={() => {
                              void removeFromThreads();
                            }}
                            className="w-full rounded-lg border border-red-500/50 px-3 py-2.5 text-sm font-medium text-red-200 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Remove from selected threads
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {activeOrganizeTool === "tags" && (
                  <div className="mt-4 space-y-5">
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-neutral-400">
                        Add tags
                      </div>

                      <div className="flex gap-2">
                        <input
                          value={tagInput}
                          onChange={(event) => {
                            setTagInput(event.target.value);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              void addTags();
                            }
                          }}
                          placeholder="Tag names, comma-separated"
                          disabled={actionBusy}
                          className="min-w-0 flex-1 rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2.5 text-sm text-neutral-100 outline-none placeholder:text-neutral-600 focus:border-purple-500 disabled:cursor-wait disabled:opacity-50"
                        />

                        <button
                          type="button"
                          disabled={!tagInput.trim() || actionBusy}
                          onClick={() => {
                            void addTags();
                          }}
                          className="rounded-lg border border-purple-500/60 px-3 py-2.5 text-sm font-medium text-purple-200 transition hover:bg-purple-500/10 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Add
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-neutral-800 pt-4">
                      <div className="text-xs font-medium text-neutral-400">
                        Remove tags
                      </div>

                      {tagMembership.length === 0 ? (
                        <p className="text-xs text-neutral-500">
                          None of these selected messages have user tags.
                        </p>
                      ) : (
                        <>
                          <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-neutral-800 bg-neutral-950/50 p-2">
                            {tagMembership.map(({ tag, count }) => {
                              const checked =
                                tagsToRemove.includes(tag);

                              return (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() => {
                                    setTagsToRemove((previous) =>
                                      checked
                                        ? previous.filter(
                                            (candidate) =>
                                              candidate !== tag
                                          )
                                        : [...previous, tag]
                                    );
                                  }}
                                  className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-sm transition hover:bg-neutral-800"
                                >
                                  <span
                                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                                      checked
                                        ? "border-purple-200 bg-purple-600 text-white"
                                        : "border-neutral-600 text-transparent"
                                    }`}
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </span>

                                  <span className="min-w-0 flex-1 truncate text-purple-200">
                                    #{tag}
                                  </span>

                                  <span className="shrink-0 text-xs text-neutral-500">
                                    {count} of {selectedCount}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <button
                            type="button"
                            disabled={
                              !tagsToRemove.length || actionBusy
                            }
                            onClick={() => {
                              void removeTags();
                            }}
                            className="w-full rounded-lg border border-red-500/50 px-3 py-2.5 text-sm font-medium text-red-200 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Remove selected tags
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="border-b border-neutral-800">
            <button
              type="button"
              onClick={() => toggleSection("message-state")}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-purple-100 transition hover:bg-neutral-800"
              aria-expanded={expandedSection === "message-state"}
            >
              Message State

              {expandedSection === "message-state" ? (
                <ChevronUp className="h-4 w-4 text-purple-300" />
              ) : (
                <ChevronDown className="h-4 w-4 text-neutral-500" />
              )}
            </button>

            {expandedSection === "message-state" && (
              <div className="space-y-4 border-t border-neutral-800 px-4 py-4">
                <SegmentedAction
                  label="Set highlight"
                  disabled={actionBusy}
                  onChoose={requestStateAction}
                  options={[
                    {
                      action: "highlight",
                      label: "Highlighted",
                    },
                    {
                      action: "unhighlight",
                      label: "Normal",
                    },
                  ]}
                />

                <SegmentedAction
                  label="Set visibility"
                  disabled={actionBusy}
                  onChoose={requestStateAction}
                  options={[
                    {
                      action: "hide",
                      label: "Hidden",
                    },
                    {
                      action: "unhide",
                      label: "Visible",
                    },
                  ]}
                />

                {enablePublic && (
                  <SegmentedAction
                    label="Set privacy"
                    disabled={actionBusy}
                    onChoose={requestStateAction}
                    options={[
                      {
                        action: "make_private",
                        label: "Private",
                      },
                      {
                        action: "make_public",
                        label: "Public",
                      },
                    ]}
                  />
                )}
              </div>
            )}
          </div>

          <div>
            <button
              type="button"
              onClick={() => toggleSection("memory")}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-purple-100 transition hover:bg-neutral-800"
              aria-expanded={expandedSection === "memory"}
            >
              Memory

              {expandedSection === "memory" ? (
                <ChevronUp className="h-4 w-4 text-purple-300" />
              ) : (
                <ChevronDown className="h-4 w-4 text-neutral-500" />
              )}
            </button>

            {expandedSection === "memory" && (
              <div className="border-t border-neutral-800 px-4 py-4">
                <SegmentedAction
                  label="Set memory"
                  disabled={actionBusy}
                  onChoose={requestStateAction}
                  options={[
                    {
                      action: "delete",
                      label: "Forgotten",
                    },
                    {
                      action: "restore_for_memory",
                      label: "Remembered",
                    },
                  ]}
                />
              </div>
            )}
          </div>

          {actionBusy && !pendingConfirmation && (
            <div className="flex items-center gap-2 border-t border-neutral-800 px-4 py-3 text-xs text-neutral-400">
              <LoaderCircle className="h-4 w-4 animate-spin text-purple-300" />
              Applying change…
            </div>
          )}

          {actionError && !pendingConfirmation && (
            <div className="border-t border-red-500/20 bg-red-950/20 px-4 py-3 text-xs text-red-200">
              {actionError}
            </div>
          )}
        </>
      )}
    </section>
  );
}