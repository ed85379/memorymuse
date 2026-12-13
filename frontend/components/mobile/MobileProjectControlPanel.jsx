"use client";

import {
  FolderOpen,
  LoaderCircle,
  Pin,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "lucide-react";

import { humanFileSize } from "@/utils/utils";

function getProjectId(project) {
  return project?._id ?? project?.id ?? "";
}

export default function MobileProjectControlPanel({
  open,
  onClose,

  projects,
  selectedProjectId,
  activeProject,
  onSelectProject,

  focus,
  onFocusChange,

  autoAssign,
  onAutoAssignChange,

  assetsByProjectId,
  assetsLoading,
  onRefreshAssets,

  injectedAssets,
  onToggleAssetInjection,
  onToggleAssetPin,
}) {
  if (!open) {
    return null;
  }

  const visibleProjects = projects.filter(
    (project) => !project.is_hidden
  );

  const projectAssets = selectedProjectId
    ? assetsByProjectId[selectedProjectId] || []
    : [];

  const isInjected = (assetId) =>
    injectedAssets.some((asset) => asset.id === assetId);

  const isPinned = (assetId) =>
    injectedAssets.some(
      (asset) => asset.id === assetId && asset.pinned
    );

  return (
    <div
      className="fixed inset-0 z-40 flex items-end bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mobile-project-control-title"
    >
      <section className="flex max-h-[88dvh] w-full flex-col rounded-t-2xl border border-neutral-700 bg-neutral-950 shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-neutral-800 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 shrink-0 text-purple-300" />

            <div className="min-w-0">
              <h2
                id="mobile-project-control-title"
                className="truncate text-base font-semibold text-purple-100"
              >
                Project Control Panel
              </h2>

              <p className="mt-0.5 truncate text-xs text-neutral-500">
                Focus, assignment, and prompt assets.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-700 text-neutral-400 transition hover:border-neutral-500 hover:text-neutral-100"
            aria-label="Close Project Control Panel"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <section>
            <label
              htmlFor="mobile-project-control-select"
              className="mb-2 block text-xs font-semibold uppercase tracking-wide text-purple-300"
            >
              Active project
            </label>

            <select
              id="mobile-project-control-select"
              value={selectedProjectId}
              onChange={(event) => {
                onSelectProject(event.target.value);
              }}
              className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2.5 text-sm text-white outline-none focus:border-purple-500"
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
          </section>

          {!activeProject ? (
            <div className="mt-5 rounded-lg border border-dashed border-neutral-700 px-3 py-4 text-sm text-neutral-500">
              Choose a project to control its focus and prompt assets.
            </div>
          ) : (
            <>
              <section className="mt-5 border-t border-neutral-800 pt-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-neutral-100">
                      Focus
                    </div>
                    <p className="mt-0.5 text-xs text-neutral-500">
                      {focus >= 1
                        ? "Project-only context"
                        : "Blend global and project context"}
                    </p>
                  </div>

                  <span className="rounded bg-purple-950/70 px-2 py-1 text-xs font-medium text-purple-200">
                    {Math.round(focus * 100)}%
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-3">
                  <span className="text-xs text-neutral-500">
                    Global
                  </span>

                  <input
                    type="range"
                    min={0.5}
                    max={1}
                    step={0.1}
                    value={focus}
                    onChange={(event) => {
                      onFocusChange(
                        Number(event.target.value)
                      );
                    }}
                    className="flex-1 accent-purple-500"
                    aria-label="Project focus"
                  />

                  <span className="text-xs text-neutral-500">
                    Project
                  </span>
                </div>
              </section>

              <section className="mt-5 border-t border-neutral-800 pt-5">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={autoAssign}
                    onChange={onAutoAssignChange}
                    className="mt-0.5 h-4 w-4 accent-purple-500"
                  />

                  <span>
                    <span className="block text-sm font-medium text-neutral-100">
                      Auto-assign messages
                    </span>

                    <span className="mt-0.5 block text-xs text-neutral-500">
                      Send new chat messages into{" "}
                      {activeProject.name}.
                    </span>
                  </span>
                </label>
              </section>

              <section className="mt-5 border-t border-neutral-800 pt-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <FolderOpen className="h-4 w-4 text-purple-300" />
                    <div className="text-sm font-medium text-neutral-100">
                      Files in Project
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onRefreshAssets}
                    disabled={assetsLoading}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-700 text-purple-300 transition hover:border-purple-500 hover:bg-purple-500/10 disabled:cursor-wait disabled:opacity-50"
                    aria-label="Refresh project assets"
                    title="Refresh assets"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${
                        assetsLoading ? "animate-spin" : ""
                      }`}
                    />
                  </button>
                </div>

                {assetsLoading ? (
                  <div className="mt-3 flex items-center gap-2 rounded-lg border border-neutral-800 px-3 py-4 text-sm text-neutral-500">
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                    Loading assets…
                  </div>
                ) : projectAssets.length === 0 ? (
                  <div className="mt-3 rounded-lg border border-dashed border-neutral-700 px-3 py-4 text-sm text-neutral-500">
                    No injectable assets are attached to this project.
                  </div>
                ) : (
                  <div className="mt-3 overflow-hidden rounded-lg border border-neutral-800">
                    {projectAssets.map((asset) => {
                      const injected = isInjected(asset.id);
                      const pinned = isPinned(asset.id);

                      return (
                        <div
                          key={asset.id}
                          className="flex items-center gap-2 border-b border-neutral-800 px-3 py-3 last:border-b-0"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm text-neutral-100">
                              {asset.name}
                            </div>

                            <div className="mt-0.5 text-xs text-neutral-500">
                              {asset.size
                                ? humanFileSize(asset.size)
                                : "asset"}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              onToggleAssetInjection(
                                asset.id,
                                asset.name
                              );
                            }}
                            className={`rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                              injected
                                ? "bg-purple-700 text-purple-100"
                                : "border border-neutral-700 text-purple-200 hover:border-purple-500 hover:bg-purple-500/10"
                            }`}
                          >
                            {injected ? "Injected" : "Inject"}
                          </button>

                          <button
                            type="button"
                            disabled={!injected}
                            onClick={() => {
                              if (injected) {
                                onToggleAssetPin(asset.id);
                              }
                            }}
                            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                              pinned
                                ? "border-purple-300 bg-purple-700 text-purple-100"
                                : "border-neutral-700 text-purple-300 hover:border-purple-500 hover:bg-purple-500/10"
                            } ${
                              !injected
                                ? "cursor-not-allowed opacity-40"
                                : ""
                            }`}
                            aria-label={
                              pinned
                                ? `Unpin ${asset.name}`
                                : `Pin ${asset.name}`
                            }
                            title={
                              pinned
                                ? "Unpin persistent injection"
                                : "Pin for every prompt"
                            }
                          >
                            <Pin className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </section>
    </div>
  );
}