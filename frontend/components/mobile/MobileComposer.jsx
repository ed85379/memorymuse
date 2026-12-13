"use client";

import { useRef, useState } from "react";
import {
  Paperclip,
  Pin,
  Plus,
  Send,
  X,
} from "lucide-react";

const ACCEPTED_TYPES = [
  ".txt",
  ".md",
  ".csv",
  ".json",
  ".yaml",
  ".yml",
  ".js",
  ".ts",
  ".py",
  ".java",
  ".c",
  ".cpp",
  ".cs",
  ".go",
  ".rb",
  ".php",
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
];

function getAssetName(asset, fallbackId) {
  return (
    asset?.display_name ||
    asset?.filename ||
    asset?.name ||
    asset?.original_filename ||
    fallbackId
  );
}

export default function MobileComposer({
  museName,
  onSubmit,
  disabled = false,

  ephemeralFiles = [],
  injectedAssets = [],
  assetsById = {},

  onAttachFile,
  onRemoveEphemeral,
  onRemoveInjectedAsset,
  onToggleInjectedAssetPin,
}) {
  const [input, setInput] = useState("");
  const fileInputRef = useRef(null);

  function send() {
    const message = input;

    if (!message.trim() || disabled) {
      return;
    }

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

  function handleFileChange(event) {
    const file = event.target.files?.[0];

    if (file) {
      onAttachFile(file);
    }

    // Allows choosing the same file twice.
    event.target.value = "";
  }

  const injectedTiles = injectedAssets
    .map((injected) => {
      const asset = assetsById[injected.id];

      if (!asset) {
        return null;
      }

      return {
        ...injected,
        name: getAssetName(asset, injected.id),
      };
    })
    .filter(Boolean);

  const hasAttachments =
    ephemeralFiles.length > 0 || injectedTiles.length > 0;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      className="shrink-0 border-t border-neutral-800 bg-neutral-950 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
    >
      {hasAttachments && (
        <div className="mb-2 flex flex-wrap gap-2">
          {ephemeralFiles.map((file) => (
            <div
              key={file.id}
              className="flex max-w-full items-center gap-1.5 rounded-lg border border-blue-400/40 bg-blue-950/40 px-2 py-1.5 text-xs text-blue-100"
            >
              <Paperclip className="h-3.5 w-3.5 shrink-0 text-blue-300" />

              <span
                className="max-w-[180px] truncate"
                title={file.name}
              >
                {file.name}
              </span>

              <button
                type="button"
                onClick={() => onRemoveEphemeral(file.id)}
                className="text-blue-300 transition hover:text-red-300"
                aria-label={`Remove ${file.name}`}
                title="Remove attachment"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}

          {injectedTiles.map((asset) => (
            <div
              key={asset.id}
              className={`flex max-w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs ${
                asset.pinned
                  ? "border border-purple-300 bg-purple-800 text-purple-50"
                  : "border border-neutral-700 bg-neutral-900 text-purple-100"
              }`}
            >
              {asset.pinned ? (
                <Pin className="h-3.5 w-3.5 shrink-0 text-yellow-300" />
              ) : (
                <Paperclip className="h-3.5 w-3.5 shrink-0 text-purple-300" />
              )}

              <span
                className="max-w-[150px] truncate"
                title={asset.name}
              >
                {asset.name}
              </span>

              <button
                type="button"
                onClick={() =>
                  onToggleInjectedAssetPin(asset.id)
                }
                className="text-purple-200 transition hover:text-yellow-200"
                aria-label={
                  asset.pinned
                    ? `Unpin ${asset.name}`
                    : `Pin ${asset.name}`
                }
                title={
                  asset.pinned
                    ? "Unpin persistent injection"
                    : "Pin for every prompt"
                }
              >
                <Pin className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() =>
                  onRemoveInjectedAsset(asset.id)
                }
                className="text-purple-200 transition hover:text-red-300"
                aria-label={`Remove ${asset.name}`}
                title="Remove injection"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-end gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => fileInputRef.current?.click()}
          className="flex h-[52px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-purple-500/60 bg-neutral-900 text-purple-200 transition hover:bg-purple-500/10 disabled:cursor-not-allowed disabled:opacity-40"
          aria-label="Attach file"
          title="Attach file"
        >
          <Plus className="h-5 w-5" />
        </button>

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

      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_TYPES.join(",")}
        className="hidden"
        onChange={handleFileChange}
      />
    </form>
  );
}