"use client";

import { LoaderCircle } from "lucide-react";

export default function MobileBulkActionConfirm({
  confirmation,
  busy = false,
  error = "",
  onCancel,
  onConfirm,
}) {
  if (!confirmation) {
    return null;
  }

  return (
    <section className="border-b border-neutral-700 bg-neutral-950 px-4 py-4">
      <h3 className="text-sm font-semibold text-purple-100">
        {confirmation.title}
      </h3>

      <p className="mt-1.5 text-sm leading-relaxed text-neutral-400">
        {confirmation.description}
      </p>

      {error && (
        <p className="mt-3 rounded-lg border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-200">
          {error}
        </p>
      )}

      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="rounded-lg border border-neutral-700 px-3 py-2 text-sm text-neutral-300 transition hover:border-neutral-500 hover:text-neutral-100 disabled:cursor-wait disabled:opacity-50"
        >
          Cancel
        </button>

        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg bg-purple-700 px-3 py-2 text-sm font-medium text-white transition hover:bg-purple-600 disabled:cursor-wait disabled:opacity-60"
        >
          {busy && (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          )}
          {confirmation.confirmLabel}
        </button>
      </div>
    </section>
  );
}