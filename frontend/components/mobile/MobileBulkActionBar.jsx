"use client";

import {
  ChevronDown,
  ChevronUp,
  X,
} from "lucide-react";

export default function MobileBulkActionBar({
  selectedCount,
  actionsOpen,
  disabled = false,
  onToggleActions,
  onCancel,
}) {
  const hasSelection = selectedCount > 0;
  const exitLabel = hasSelection ? "Done" : "Cancel";

  return (
    <div className="shrink-0 border-t border-neutral-800 bg-neutral-950 px-3 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      <div className="flex items-center gap-2">
        <div
          className="min-w-0 flex-1 text-sm font-medium text-purple-100"
          aria-live="polite"
        >
          {selectedCount} selected
        </div>

        <button
          type="button"
          onClick={onToggleActions}
          disabled={!hasSelection || disabled}
          className="flex h-10 items-center gap-1.5 rounded-lg border border-purple-500/60 px-3 text-sm font-medium text-purple-100 transition hover:bg-purple-500/10 disabled:cursor-not-allowed disabled:border-neutral-700 disabled:text-neutral-600"
        >
          Select actions

          {actionsOpen ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronUp className="h-4 w-4" />
          )}
        </button>

        <button
          type="button"
          onClick={onCancel}
          className="flex h-10 items-center gap-1.5 rounded-lg border border-neutral-700 px-3 text-sm text-neutral-300 transition hover:border-red-400 hover:bg-red-500/10 hover:text-red-200"
        >
          <X className="h-4 w-4" />
          {exitLabel}
        </button>
      </div>
    </div>
  );
}