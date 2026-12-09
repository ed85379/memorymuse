"use client";

import { useEffect, useState } from "react";
import {
  LoaderCircle,
  Split,
  X,
} from "lucide-react";

import {
  updateThread,
  upsertThreadInState,
} from "@/utils/threadActions";

export default function MobileThreadSetup({
  open,
  thread,
  setThreads,
  onClose,
}) {
  const [guidanceDraft, setGuidanceDraft] =
    useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) {
      return;
    }

    setGuidanceDraft(thread?.guidance || "");
    setError("");
  }, [open, thread?.thread_id]);

  async function handleSave() {
    if (!thread || saving) {
      return;
    }

    setSaving(true);
    setError("");

    try {
      const updated = await updateThread(thread.thread_id, {
        guidance: guidanceDraft.trim() || null,
      });

      upsertThreadInState(setThreads, updated);
      onClose();
    } catch (saveError) {
      console.error(
        "Failed to update mobile thread setup:",
        saveError
      );

      setError(
        saveError.message ||
          "Failed to save this thread’s guidance."
      );
    } finally {
      setSaving(false);
    }
  }

  if (!open || !thread) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mobile-thread-setup-title"
    >
      <section className="flex max-h-[88dvh] w-full flex-col rounded-t-2xl border border-neutral-700 bg-neutral-950 shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-neutral-800 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <Split className="h-5 w-5 shrink-0 text-purple-300" />

            <div className="min-w-0">
              <h2
                id="mobile-thread-setup-title"
                className="text-base font-semibold text-purple-100"
              >
                Thread Setup
              </h2>

              <p className="mt-0.5 truncate text-xs text-neutral-500">
                {thread.title || "Untitled thread"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-700 text-neutral-400 transition hover:border-neutral-500 hover:text-neutral-100 disabled:cursor-wait disabled:opacity-50"
            aria-label="Close Thread Setup"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <label className="block">
            <span className="block text-sm font-medium text-neutral-200">
              Thread Guidance
            </span>

            <span className="mt-1 block text-xs leading-relaxed text-neutral-500">
              Persistent purpose, assumptions, or working agreements
              for this room.
            </span>

            <textarea
              value={guidanceDraft}
              onChange={(event) => {
                setGuidanceDraft(event.target.value);
              }}
              rows={9}
              disabled={saving}
              placeholder="What is this room for? How should your muse treat information and respond here?"
              className="mt-3 w-full resize-y rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-3 text-sm leading-relaxed text-neutral-100 outline-none placeholder:text-neutral-600 focus:border-purple-500 disabled:cursor-wait disabled:opacity-60"
            />
          </label>

          {error && (
            <div className="mt-3 rounded-lg border border-red-500/30 bg-red-950/20 px-3 py-2.5 text-sm text-red-200">
              {error}
            </div>
          )}
        </div>

        <footer className="flex shrink-0 justify-end gap-2 border-t border-neutral-800 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-neutral-700 px-3 py-2 text-sm text-neutral-300 transition hover:bg-neutral-800 disabled:cursor-wait disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={() => {
              void handleSave();
            }}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-purple-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-purple-500 disabled:cursor-wait disabled:opacity-60"
          >
            {saving && (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            )}
            {saving ? "Saving…" : "Save Setup"}
          </button>
        </footer>
      </section>
    </div>
  );
}