"use client";

import { useState } from "react";
import { Send } from "lucide-react";

export default function MobileComposer({
  museName,
  onSubmit,
  disabled = false,
}) {
  const [input, setInput] = useState("");

  function send() {
    const message = input;

    if (!message.trim() || disabled) {
      return;
    }

    // Match the old behavior: clear immediately once the turn is accepted.
    setInput("");
    void onSubmit(message);
  }

  function handleKeyDown(event) {
    if (
      event.key === "Enter" &&
      (event.ctrlKey || event.metaKey)
    ) {
      event.preventDefault();
      send();
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      className="shrink-0 border-t border-neutral-800 bg-neutral-950 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
    >
      <div className="flex items-end gap-2">
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleKeyDown}
          rows={2}
          placeholder={`Say something to ${museName}…`}
          className="min-h-[52px] flex-1 resize-none rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-3 text-sm text-white outline-none placeholder:text-neutral-600 focus:border-purple-500"
        />

        <button
          type="submit"
          disabled={!input.trim() || disabled}
          aria-label="Send message"
          className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-purple-700 text-white transition hover:bg-purple-600 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send className="h-5 w-5" />
        </button>
      </div>
    </form>
  );
}