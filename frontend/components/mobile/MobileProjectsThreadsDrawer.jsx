"use client";

import { useMemo, useState } from "react";
import {
  BookMarked,
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Split,
  X,
  SlidersHorizontal,
} from "lucide-react";

function getProjectId(project) {
  return project?._id ?? project?.id ?? "";
}

function getThreadId(thread) {
  return thread?.thread_id ?? thread?.id ?? "";
}

function ThreadTypeIcon({ thread, className = "" }) {
  const Icon = thread?.type === "scene"
    ? Clapperboard
    : Split;

  return <Icon className={className} />;
}

export default function MobileProjectsThreadsDrawer({
  isOpen,
  onToggle,

  projects,
  projectsLoading,
  projectsError,

  activeProject,
  onSelectProject,
  onClearProject,
  onManageProject,

  threads,
  threadsLoading,
  threadsError,
  activeThread,
  onSelectThread,
  onClearThread,
  onManageThreads,
}) {
  const [threadPickerOpen, setThreadPickerOpen] =
    useState(false);

  const visibleProjects = projects.filter(
    (project) => !project.is_hidden
  );

  // Hidden threads are still usable rooms; archived threads are not
  // part of the ordinary active-picker surface.
  const selectableThreads = useMemo(
    () =>
      [...threads]
        .filter((thread) => !thread.is_archived)
        .sort((a, b) =>
          (a.title || "").localeCompare(b.title || "")
        ),
    [threads]
  );

  const activeProjectId = getProjectId(activeProject);
  const activeThreadId = getThreadId(activeThread);

  return (
    <section className="shrink-0 border-b border-neutral-800 bg-neutral-950">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="flex w-full items-start justify-between px-4 py-3 text-left transition hover:bg-neutral-900/70"
      >
        <div className="min-w-0">
          <div className="text-sm font-medium text-purple-100">
            Projects & Threads
          </div>

          {activeProject && (
            <div className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-neutral-500">
              <BookMarked className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {activeProject.name}
              </span>
            </div>
          )}

          {activeThread && (
            <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-neutral-300">
              <ThreadTypeIcon
                thread={activeThread}
                className="h-3.5 w-3.5 shrink-0"
              />
              <span className="truncate">
                {activeThread.title || "Untitled thread"}
              </span>
            </div>
          )}
        </div>

        {isOpen ? (
          <ChevronUp
            className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500"
            aria-hidden="true"
          />
        ) : (
          <ChevronDown
            className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500"
            aria-hidden="true"
          />
        )}
      </button>

      {isOpen && (
        <div className="space-y-5 border-t border-neutral-800 px-4 py-4">
          <div>
            <label
              htmlFor="mobile-project-select"
              className="mb-2 block text-xs font-semibold uppercase tracking-wide text-purple-300"
            >
              Project
            </label>

            <div className="flex items-center gap-2">
              <select
                id="mobile-project-select"
                value={activeProjectId}
                disabled={projectsLoading}
                onChange={(event) => {
                  onSelectProject(event.target.value);
                }}
                className="min-w-0 flex-1 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2.5 text-sm text-white outline-none focus:border-purple-500 disabled:cursor-wait disabled:opacity-60"
              >
                <option value="">General chat</option>

                {visibleProjects.map((project) => {
                  const projectId = getProjectId(project);

                  return (
                    <option key={projectId} value={projectId}>
                      {project.name}
                    </option>
                  );
                })}
              </select>

              {activeProject && (
                <button
                  type="button"
                  onClick={onClearProject}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-neutral-700 text-neutral-400 transition hover:border-red-400 hover:text-red-300"
                  aria-label={`Clear ${activeProject.name} project context`}
                  title="Clear project context"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {projectsLoading && (
              <p className="mt-2 text-xs text-neutral-500">
                Loading projects…
              </p>
            )}

            {projectsError && (
              <p className="mt-2 text-xs text-red-300">
                {projectsError}
              </p>
            )}
          </div>
          
          <button
            type="button"
            onClick={onManageProject}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-700 px-3 py-2.5 text-sm text-neutral-300 transition hover:border-purple-500 hover:bg-purple-500/10 hover:text-purple-100"
          >
            <SlidersHorizontal className="h-4 w-4 text-purple-300" />
            Project controls…
          </button>

          <div className="border-t border-neutral-800 pt-4">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-purple-300">
              Thread
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setThreadPickerOpen((open) => !open);
                }}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2.5 text-left text-sm text-white outline-none transition hover:border-purple-500"
                aria-expanded={threadPickerOpen}
              >
                {activeThread ? (
                  <>
                    <ThreadTypeIcon
                      thread={activeThread}
                      className="h-4 w-4 shrink-0 text-purple-300"
                    />
                    <span className="truncate">
                      {activeThread.title || "Untitled thread"}
                    </span>
                  </>
                ) : (
                  <span className="text-neutral-500">
                    Choose a thread…
                  </span>
                )}

                <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-neutral-500" />
              </button>

              {activeThread && (
                <button
                  type="button"
                  onClick={() => {
                    onClearThread();
                    setThreadPickerOpen(false);
                  }}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-neutral-700 text-neutral-400 transition hover:border-red-400 hover:text-red-300"
                  aria-label={`Close ${activeThread.title || "thread"}`}
                  title="Close thread"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {threadPickerOpen && (
              <div className="mt-2 overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950">
                {threadsLoading && (
                  <p className="px-3 py-3 text-xs text-neutral-500">
                    Loading threads…
                  </p>
                )}

                {threadsError && (
                  <p className="px-3 py-3 text-xs text-red-300">
                    {threadsError}
                  </p>
                )}

                {!threadsLoading &&
                  !threadsError &&
                  selectableThreads.length === 0 && (
                    <p className="px-3 py-3 text-xs text-neutral-500">
                      No active threads yet.
                    </p>
                  )}

                {!threadsLoading &&
                  !threadsError &&
                  selectableThreads.map((thread) => {
                    const threadId = getThreadId(thread);
                    const selected = threadId === activeThreadId;

                    return (
                      <button
                        key={threadId}
                        type="button"
                        onClick={() => {
                          onSelectThread(threadId);
                          setThreadPickerOpen(false);
                        }}
                        className={`flex w-full items-center gap-2 border-b border-neutral-900 px-3 py-3 text-left text-sm transition last:border-b-0 ${
                          selected
                            ? "bg-purple-950/50 text-purple-100"
                            : "text-neutral-200 hover:bg-neutral-900"
                        }`}
                        aria-current={selected ? "true" : undefined}
                      >
                        <ThreadTypeIcon
                          thread={thread}
                          className="h-4 w-4 shrink-0 text-purple-300"
                        />

                        <span className="min-w-0 flex-1 truncate">
                          {thread.title || "Untitled thread"}
                        </span>

                        {selected && (
                          <Check className="h-4 w-4 shrink-0 text-purple-300" />
                        )}
                      </button>
                    );
                  })}
              </div>
            )}
            <button
              type="button"
              onClick={onManageThreads}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-700 px-3 py-2.5 text-sm text-neutral-300 transition hover:border-purple-500 hover:bg-purple-500/10 hover:text-purple-100"
            >
              <Split className="h-4 w-4 text-purple-300" />
              Manage threads…
            </button>
          </div>
        </div>
      )}
    </section>
  );
}