"use client";

export default function MobileShell({ children }) {
  return (
    <div className="flex h-[100dvh] min-h-0 w-full flex-col overflow-hidden bg-neutral-950 text-white">
      <header className="flex shrink-0 items-center justify-between border-b border-neutral-800 bg-neutral-950 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-700 text-lg text-purple-200"
            aria-hidden="true"
          >
            ☰
          </span>

          <div className="min-w-0">
            <div className="truncate text-sm font-semibold tracking-wide text-purple-100">
              MemoryMuse
            </div>
            <div className="text-xs text-neutral-500">Mobile</div>
          </div>
        </div>

        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-700 text-lg text-neutral-400"
          aria-hidden="true"
        >
          ⚙
        </span>
      </header>

      {children}
    </div>
  );
}