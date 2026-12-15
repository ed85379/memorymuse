"use client";
import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";
import MessageActions from "./MessageActions";
import TTSController from "./TTSController";
import {
  BookMarked,
  Check,
  Dices,
  EyeOff,
  GripVertical,
  MessageCircleHeart,
  MessageCircleOff,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";

const formatTimestamp = (utcString) => {
  if (!utcString) return "";
  const dt = new Date(utcString);
  return dt.toLocaleString();
};

// --- 1. Split out custom XML-ish blocks ---
function splitCustomBlocks(raw) {
  if (!raw) return [];

  const result = [];
  let lastIndex = 0;

  const regex =
    /<(command-response|muse-(experience|interlude)|gm-note)>([\s\S]*?)<\/\1>/gi;
  let match;

  while ((match = regex.exec(raw)) !== null) {
    const before = raw.slice(lastIndex, match.index);
    if (before) {
      result.push({ type: "markdown", text: before });
    }

    if (match[1] === "command-response") {
      let inner = match[3];
      const internalMatch = inner.match(
        /<internal-data>([\s\S]*?)<\/internal-data>/i
      );
      let visible = inner;
      if (internalMatch) {
        visible = inner.replace(internalMatch[0], "").trim();
      }

      // If nothing is left after removing internal-data, skip this block entirely
      if (!visible) {
        lastIndex = regex.lastIndex;
        continue;
      }

      result.push({ type: "command", text: visible });
    } else if (match[1] === "gm-note") {
      result.push({ type: "gm", text: match[3].trim() });
    } else {
      const museType = match[2]; // "experience" or "interlude"
      result.push({ type: "muse", museType, text: match[3].trim() });
    }


    lastIndex = regex.lastIndex;
  }

  if (lastIndex < raw.length) {
    result.push({ type: "markdown", text: raw.slice(lastIndex) });
  }

  return result;
}

// --- 2. Command + Muse components ---

function CommandResponse({ text }) {
  return (
    <div className="my-1 rounded-md bg-purple-900/50 border border-purple-500/25 px-3 py-2 text-[0.9rem] text-purple-100/90">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>
        {text}
      </ReactMarkdown>
    </div>
  );
}

function MuseBlock({ museType, text }) {
  const label =
    museType === "experience" ? "Muse Experience" : "Muse Interlude";
  return (
    <details open className="text-sm text-neutral-300 italic my-4 mt-4">
      <summary className="cursor-pointer select-none text-purple-400">
        {label}
      </summary>
      <div className="mt-0 pl-3 border-l border-neutral-700">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>
          {text}
        </ReactMarkdown>
      </div>
    </details>
  );
}

function GmNote({ gmType, text }) {
  const label = "GM Note";
  return (
    <details className="text-sm text-neutral-300 italic my-4 mt-4">
      <summary className="cursor-pointer select-none text-purple-400">
        {label}
      </summary>
      <div className="mt-0 pl-3 border-l border-neutral-700">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>
          {text}
        </ReactMarkdown>
      </div>
    </details>
  );
}

function MessageAsset({ asset }) {
  if (asset.mimetype?.startsWith("image/")) {
    return <ImageAsset asset={asset} />;
  }

  return <FileAsset asset={asset} />;
}

function ImageAsset({ asset }) {
  const src = `/api/assets/${asset.asset_id}/content`;
  const filename =
    asset.display_name || asset.filename || "attached-image";

  const aspectRatio =
    asset.width && asset.height
      ? `${asset.width} / ${asset.height}`
      : undefined;

  return (
    <figure className="message-image-asset">
      <a
        className="message-image-link"
        href={src}
        target="_blank"
        rel="noopener noreferrer"
        title="Open image in new tab"
      >
        <div
          className="message-image-frame"
          style={{ aspectRatio }}
        >
          <img
            src={src}
            alt={filename}
            loading="lazy"
          />
        </div>
      </a>

      <figcaption className="message-asset-caption">
        <span className="message-asset-name">{filename}</span>

        <span className="message-asset-actions">
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open
          </a>

          <a
            href={src}
            download={filename}
          >
            Download
          </a>
        </span>
      </figcaption>
    </figure>
  );
}

function iconForMimetype(mimetype = "", filename = "") {
  const type = mimetype.toLowerCase();
  const name = filename.toLowerCase();

  if (type.startsWith("image/")) return "🖼️";
  if (type.startsWith("audio/")) return "🎵";
  if (type.startsWith("video/")) return "🎬";
  if (type.startsWith("text/")) return "📄";

  if (type === "application/pdf" || name.endsWith(".pdf")) {
    return "📕";
  }

  if (
    type.includes("zip") ||
    type.includes("compressed") ||
    name.endsWith(".zip") ||
    name.endsWith(".tar") ||
    name.endsWith(".gz") ||
    name.endsWith(".7z") ||
    name.endsWith(".rar")
  ) {
    return "🗜️";
  }

  if (
    type.includes("json") ||
    type.includes("javascript") ||
    type.includes("xml") ||
    type.includes("html") ||
    name.endsWith(".js") ||
    name.endsWith(".jsx") ||
    name.endsWith(".ts") ||
    name.endsWith(".tsx") ||
    name.endsWith(".json") ||
    name.endsWith(".html") ||
    name.endsWith(".css") ||
    name.endsWith(".py") ||
    name.endsWith(".md")
  ) {
    return "💻";
  }

  if (
    type.includes("word") ||
    type.includes("officedocument.wordprocessingml") ||
    name.endsWith(".doc") ||
    name.endsWith(".docx")
  ) {
    return "📝";
  }

  if (
    type.includes("excel") ||
    type.includes("spreadsheet") ||
    name.endsWith(".xls") ||
    name.endsWith(".xlsx") ||
    name.endsWith(".csv")
  ) {
    return "📊";
  }

  if (
    type.includes("powerpoint") ||
    type.includes("presentation") ||
    name.endsWith(".ppt") ||
    name.endsWith(".pptx")
  ) {
    return "📽️";
  }

  return "📎";
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";

  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );

  const value = bytes / Math.pow(1024, index);

  return `${value.toFixed(value >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
}

function FileAsset({ asset }) {
  const href = `/api/assets/${asset.asset_id}/content`;
  const displayName = asset.display_name || asset.filename || asset.asset_id;

  return (
    <a className="message-file-asset" href={href} download>
      <span className="file-icon">
        {iconForMimetype(asset.mimetype, displayName)}
      </span>

      <span className="file-info">
        <span className="file-name">
          {displayName}
        </span>

        {asset.size && (
          <span className="file-size">
            {formatBytes(asset.size)}
          </span>
        )}
      </span>
    </a>
  );
}

function gameIconForType(gameType) {
  switch (gameType) {
    case "chess":
      return "♟";
    default:
      return "🎲";
  }
}

function GameTurnOutput({ turnActions }) {
  if (!Array.isArray(turnActions)) return null;

  const gameTurns = turnActions.filter(
    (action) => action?.action_type === "take_game_turn"
  );

  if (gameTurns.length === 0) return null;

  return (
    <div className="mt-3 space-y-2">
      {gameTurns.map((action, index) => {
        const narration = action.narration || "Game turn recorded.";
        const boardAscii = action.table?.board_ascii;

        return (
          <div
            key={`${action.game_id || "game"}-${index}`}
            className="rounded-md border border-purple-500/25 bg-neutral-950/35 px-3 py-2"
          >
            <div className="flex items-start gap-2 text-sm text-purple-100">
              <span
                className="mt-[1px] select-none text-base leading-none"
                title={action.game_type || "game"}
              >
                {gameIconForType(action.game_type)}
              </span>

              <div className="min-w-0 leading-snug">{narration}</div>
            </div>

            {boardAscii && (
              <details className="mt-2 text-xs">
                <summary className="cursor-pointer select-none text-purple-300 hover:text-purple-200">
                  Show board
                </summary>

                <pre className="mt-2 overflow-x-auto rounded border border-neutral-800 bg-neutral-950 px-3 py-2 font-mono text-[0.72rem] leading-relaxed text-neutral-300 whitespace-pre">
                  {boardAscii}
                </pre>
              </details>
            )}
          </div>
        );
      })}
    </div>
  );
}

function DiceRollResult({ result }) {
  const {
    expression,
    rolls,
    modifier,
    total,
    reason,
    visibility,
  } = result;

  if (visibility === "hidden") {
    return (
      <div className="rounded-md border border-purple-500/20 bg-neutral-950/30 px-3 py-2">
        <div className="flex items-center gap-2 text-sm text-purple-100">
          <Dices
            className="shrink-0 text-purple-300"
            size={18}
            aria-hidden="true"
          />
          <span>Hidden dice were rolled.</span>
        </div>
      </div>
    );
  }

  const rollText =
    Array.isArray(rolls) && rolls.length > 0
      ? rolls.join(" + ")
      : null;

  const modifierText =
    typeof modifier === "number" && modifier !== 0
      ? `${modifier > 0 ? "+" : "−"} ${Math.abs(modifier)}`
      : null;

  return (
    <div className="rounded-md border border-purple-500/25 bg-neutral-950/35 px-3 py-2">
      <div className="flex items-start gap-2 text-sm text-purple-100">
        <Dices
          className="mt-0.5 shrink-0 text-purple-300"
          size={28}
          aria-hidden="true"
        />

        <div className="min-w-0 leading-snug">
          <div className="font-medium">
            Reason: {reason || "Dice roll"}
          </div>

          <div className="mt-0.5 text-xs text-neutral-300">
            {expression && (
              <span className="text-purple-200">{expression}</span>
            )}

            {rollText && (
              <>
                {expression && <span className="mx-1">→</span>}
                <span>{rollText}</span>
              </>
            )}

            {modifierText && (
              <span className="ml-1">{modifierText}</span>
            )}

            {typeof total === "number" && (
              <>
                <span className="mx-1">=</span>
                <strong className="text-purple-100">{total}</strong>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// To add a visible tool result:
// 1. Return a display-safe metadata.tool_results item with a stable `kind`.
// 2. Add a JSX renderer here.
// 3. Register that renderer below.
// Invisible/backstage tools simply return no tool_results item.

const TOOL_RESULT_RENDERERS = {
  dice_roll: DiceRollResult,
};

function ToolResults({ results }) {
  if (!Array.isArray(results) || results.length === 0) {
    return null;
  }

  return (
    <div className="mt-3 space-y-2">
      {results.map((result, index) => {
        const Renderer = TOOL_RESULT_RENDERERS[result?.kind];

        if (!Renderer) {
          console.warn("Unknown tool result kind:", result?.kind, result);
          return null;
        }

        return (
          <Renderer
            key={result.call_id || `${result.kind}-${index}`}
            result={result}
          />
        );
      })}
    </div>
  );
}

// --- 3. Main MessageItem ---

const MessageItem = React.memo(
  React.forwardRef(function MessageItemInner(props, ref) {
    const {

      audioControls,
      presentation = "desktop",
      msg,
      setMessages,
      setThreadMessages,
      setAltMessages,
      projects,
      projectsLoading,
      projectMap,

      threads,


      tagDialogOpen,
      setTagDialogOpen,
      projectDialogOpen,
      setProjectDialogOpen,
      museName,
      mode,
      connecting,
      showTtsControls = true,
      showMessageActions = true,



      onReturnToThisMoment,
      multiSelectEnabled,
      isSelected,
      onToggleSelect,
      onLongPress,

      setShowSingleThreadPanel,
      setThreadPanelOpen,
      showSingleThreadPanel,
      handleCreateThread,
      handleJoinThread,
      handleLeaveThread,
      clearSelectionAndExit,
    } = props;

  const [showRaw, setShowRaw] = React.useState(false);

  const longPressTimerRef = React.useRef(null);
  const longPressStartRef = React.useRef(null);
  const suppressNextClickRef = React.useRef(false);

  React.useEffect(() => {
    return () => {
      if (longPressTimerRef.current) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  if (!msg) return <div>[No message]</div>;

  const rawText = msg.message || msg.text || "";
  const blocks = splitCustomBlocks(rawText);

  // --- role → bubbleClass / displayName, same logic you had ---

  const effectiveRole = msg.from || msg.role || "";
  let displayName = "Other";
  let bubbleClass = "bg-purple-900 text-white self-start text-left";

  if (effectiveRole === "user") {
    displayName = "You";
    bubbleClass = "bg-neutral-800 text-purple-100 self-end text-left";
  } else if (effectiveRole === "muse" || effectiveRole === "assistant") {
    displayName = museName;
    bubbleClass = "bg-purple-950 text-white self-start text-left";
  } else if (effectiveRole === "other" || effectiveRole === "friend") {
    displayName = msg.username ? msg.username : "Friend";
    bubbleClass = "bg-neutral-700 text-white self-start text-left";
  } else if (effectiveRole) {
    displayName = effectiveRole
      .replace(/_/g, " ")
      .replace(/\b\w/g, (l) => l.toUpperCase());
    bubbleClass = "bg-purple-900 text-white self-start text-left";
  }

  const rightAlign = effectiveRole === "user";
  const isPrivate = !!msg.is_private;
  const isHidden = !!msg.is_hidden;
  const isRemembered = !!msg.remembered;
  const isDeleted = !!msg.is_deleted;
  const inProject = msg.project_id;
  const userTags =
    msg.user_tags?.filter(
      (t) =>
        t !== "private" &&
        t !== "hidden" &&
        t !== "deleted" &&
        t !== "remembered"
    ) || [];
  const bubbleWidth = "max-w-full sm:max-w-[80%]";

  const isInteractiveTarget = (target) =>
    Boolean(
      target?.closest?.(
        "button, a, summary, input, textarea, select, label"
      )
    );

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }

    longPressStartRef.current = null;
  };

  const armLongPress = (event) => {
    if (
      presentation !== "mobile" ||
      multiSelectEnabled ||
      !onLongPress
    ) {
      return;
    }

    if (
      event.pointerType === "mouse" &&
      event.button !== 0
    ) {
      return;
    }

    longPressStartRef.current = {
      x: event.clientX,
      y: event.clientY,
    };

    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressStartRef.current = null;
      suppressNextClickRef.current = true;

      onLongPress(msg.message_id);
    }, 525);
  };

  const handlePointerDown = (event) => {
    if (isInteractiveTarget(event.target)) {
      return;
    }

    armLongPress(event);
  };

  const handleSelectionGripPointerDown = (event) => {
    event.preventDefault();
    event.stopPropagation();
    armLongPress(event);
  };

  const handlePointerMove = (event) => {
    const start = longPressStartRef.current;

    if (!start) {
      return;
    }

    const movedX = Math.abs(event.clientX - start.x);
    const movedY = Math.abs(event.clientY - start.y);

    // A scroll gesture is not a long press.
    if (movedX > 12 || movedY > 12) {
      clearLongPress();
    }
  };

  const handleClick = (event) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    if (!multiSelectEnabled) {
      return;
    }

    if (isInteractiveTarget(event.target)) {
      return;
    }

    onToggleSelect?.(msg.message_id);
  };

  const headingBase = "font-semibold text-purple-100";

  return (
    <div
      ref={ref}
      className={`space-y-1 flex flex-col ${
        rightAlign ? "items-end" : "items-start"
      }`}
    >
      <div className={`${bubbleWidth} ${rightAlign ? "ml-auto" : ""}`}>
        <div className="mb-1 flex w-full items-center justify-between">
          <div>
            <div className="text-xs text-neutral-400">{displayName}</div>
            <div className="text-xs text-neutral-500">
              {formatTimestamp(msg.timestamp)}
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs select-none">
            <span
              className={
                showRaw
                  ? "text-purple-300"
                  : "text-neutral-500"
              }
            >
              Raw Text
            </span>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowRaw((current) => !current);
              }}
              className={`relative inline-flex h-4 w-8 shrink-0 rounded-full transition-colors duration-200
                ${showRaw ? "bg-purple-600" : "bg-neutral-700"}
                hover:${showRaw ? "bg-purple-500" : "bg-neutral-600"}
                focus:outline-none focus:ring-2 focus:ring-purple-500/60 focus:ring-offset-1 focus:ring-offset-black`}
              aria-pressed={showRaw}
              aria-label={showRaw ? "Show formatted message" : "Show raw message text"}
              title={showRaw ? "Show formatted message" : "Show raw message text"}
            >
              <span
                className={`absolute left-0.5 top-0.5 h-3 w-3 rounded-full bg-white shadow-sm transition-transform duration-200
                  ${showRaw ? "translate-x-4" : "translate-x-0"}`}
              />
            </button>
          </div>
        </div>
        <div
          className={`relative group text-sm px-3 py-2 rounded-lg whitespace-pre-wrap ${bubbleClass}
            ${
              isSelected && multiSelectEnabled
                ? "ring-2 ring-purple-500 ring-offset-2 ring-offset-neutral-900"
                : ""
            }
            ${
              presentation === "mobile"
                ? "pl-10"
                : ""
            }
            ${
              presentation === "mobile" && multiSelectEnabled
                ? "cursor-pointer"
                : ""
            }
          `}
          onClick={handleClick}
        >
          {presentation === "mobile" &&
            !multiSelectEnabled &&
            onLongPress && (
              <button
                type="button"
                onPointerDown={handleSelectionGripPointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={clearLongPress}
                onPointerCancel={clearLongPress}
                onContextMenu={(event) => {
                  event.preventDefault();
                }}
                onClick={(event) => {
                  // This control is hold-only. Do not let its
                  // post-hold click bubble into the bubble handler.
                  event.preventDefault();
                  event.stopPropagation();
                  suppressNextClickRef.current = false;
                }}
                className="absolute left-2 top-2 z-10 flex h-7 w-6 touch-none select-none items-center justify-center rounded text-neutral-500 transition hover:bg-neutral-800 hover:text-purple-300 active:bg-purple-950 active:text-purple-200"
                aria-label="Hold to select this message"
                title="Hold to select message"
              >
                <GripVertical className="h-4 w-4" />
              </button>
            )}
          {presentation === "mobile" && multiSelectEnabled && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onToggleSelect?.(msg.message_id);
              }}
              className={`absolute left-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border transition ${
                isSelected
                  ? "border-purple-200 bg-purple-600 text-white"
                  : "border-purple-500 bg-neutral-900 text-transparent hover:bg-neutral-800"
              }`}
              aria-pressed={isSelected}
              aria-label={
                isSelected
                  ? "Deselect message"
                  : "Select message"
              }
            >
              <Check className="h-3.5 w-3.5" />
            </button>
          )}
          {/* NEW: markdown renderer instead of dangerouslySetInnerHTML */}
          <div className="max-w-none text-sm leading-snug pt-4 pb-6">
            {showRaw ? (
              <div className="mt-2 overflow-hidden rounded bg-black/30">
                <div className="flex justify-end bg-neutral-900/80 px-2 py-1 text-[0.65rem] text-neutral-400">
                  <button
                    type="button"
                    className="rounded bg-neutral-800 px-1.5 py-0.5 text-neutral-200 hover:bg-neutral-700"
                    onClick={async (e) => {
                      e.stopPropagation();

                      try {
                        await navigator.clipboard.writeText(rawText);
                      } catch (err) {
                        console.error("Failed to copy raw text:", err);
                      }
                    }}
                  >
                    Copy
                  </button>
                </div>
                <pre className="max-w-full overflow-x-auto whitespace-pre-wrap break-words p-3 font-mono text-xs leading-relaxed text-purple-100">
                  {rawText}
                </pre>
              </div>
            ) : (
              blocks.map((block, idx) => {
              if (block.type === "markdown") {
                return (
                  <ReactMarkdown
                    key={idx}
                    remarkPlugins={[remarkGfm]}
                    components={{
                      h1: ({ children }) => (
                        <h1 className={`${headingBase} text-lg mt-2 mb-1`}>
                          {children}
                        </h1>
                      ),
                      h2: ({ children }) => (
                        <h2 className={`${headingBase} text-base mt-2 mb-1`}>
                          {children}
                        </h2>
                      ),
                      h3: ({ children }) => (
                        <h3 className={`${headingBase} text-sm mt-2 mb-1`}>
                          {children}
                        </h3>
                      ),
                      h4: ({ children }) => (
                        <h4 className={`${headingBase} text-xs uppercase tracking-wide mt-2 mb-1 text-purple-300`}>
                          {children}
                        </h4>
                      ),
                      table: ({ children }) => (
                        <div className="my-2 overflow-x-auto">
                          <table className="w-full border-collapse text-xs">
                            {children}
                          </table>
                        </div>
                      ),
                      thead: ({ children }) => (
                        <thead className="bg-neutral-900 text-purple-200">
                          {children}
                        </thead>
                      ),
                      th: ({ children }) => (
                        <th className="border border-neutral-700 px-2 py-1 text-left font-semibold">
                          {children}
                        </th>
                      ),
                      td: ({ children }) => (
                        <td className="border border-neutral-800 px-2 py-1 align-top">
                          {children}
                        </td>
                      ),
                      p: ({ node, ...props }) => (
                        <p className="my-0.5" {...props} />
                      ),
                      ul: ({ node, ...props }) => (
                        <ul className="my-0.5 ml-4 list-disc" {...props} />
                      ),
                      ol: ({ node, ...props }) => (
                        <ol className="my-0.5 ml-4 list-decimal" {...props} />
                      ),
                      li: ({ node, ...props }) => (
                        <li className="my-0.5" {...props} />
                      ),
                      blockquote: ({ node, ...props }) => (
                        <blockquote
                          className="my-1 pl-2 border-l border-neutral-700 text-neutral-300 italic"
                          {...props}
                        />
                      ),
                      a: ({ node, ...props }) => (
                        <a
                          {...props}
                          target="_blank"
                          rel="noreferrer"
                          className="text-purple-300 underline hover:text-purple-200"
                        />
                      ),
                      img: ({ node, ...props }) => (
                        <img
                          {...props}
                          className="max-w-full max-h-64 rounded border border-neutral-700"
                        />
                      ),
                      code({ inline, className, children, ...props }) {
                        const text = String(children || "");
                        const hasLanguage = /language-\w+/.test(className || "");

                        // Optional: map short aliases → real languages
                        const langAliasMap = {
                          js: "javascript",
                          ts: "typescript",
                          tsx: "tsx",
                          sh: "bash",
                          shell: "bash",
                        };

                        const match = /language-(\w+)/.exec(className || "");
                        const rawLang = match ? match[1] : "";
                        const language = langAliasMap[rawLang] || rawLang || "plaintext";

                        // 1) True inline code: `like this`
                        if (inline) {
                          return (
                            <code
                              className="bg-[#22172b] text-purple-300 px-[0.15em] py-[0.15em]
                                         rounded-md text-[0.98em] font-mono"
                              {...props}
                            >
                              {children}
                            </code>
                          );
                        }

                        // 2) “Inline-looking” but parsed as block:
                        //    no language, single line → style like inline, still on its own line
                        if (!hasLanguage && !text.includes("\n")) {
                          return (
                            <code
                              className="bg-[#22172b] text-purple-300 px-[0.15em] py-[0.15em]
                                         rounded-md text-[0.98em] font-mono"
                              {...props}
                            >
                              {children}
                            </code>
                          );
                        }

                        // 3) Real fenced blocks: ```js ... ``` → use SyntaxHighlighter
                        const codeString = text.replace(/\n$/, ""); // trim trailing newline react-markdown adds

                        return (
                          <div className="my-1 rounded-md bg-neutral-950/90 border border-neutral-800 overflow-hidden">
                            <div className="flex items-center justify-between px-2 py-1 text-[0.65rem] bg-neutral-900/80 text-neutral-400">
                              <span className="uppercase tracking-wide">
                                {language || "code"}
                              </span>
                              <button
                                type="button"
                                className="px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-200 hover:bg-neutral-700"
                                onClick={async e => {
                                  e.stopPropagation();
                                  try {
                                    await navigator.clipboard.writeText(codeString);
                                    // optional: tiny visual feedback later
                                  } catch (err) {
                                    console.error("Failed to copy code:", err);
                                  }
                                }}
                              >
                                Copy
                              </button>
                            </div>
                            <SyntaxHighlighter
                              style={vscDarkPlus}
                              language={language}
                              PreTag="div"
                              customStyle={{
                                margin: 0,
                                padding: "0.5rem 0.75rem",
                                background: "transparent",
                                fontSize: "0.8rem",
                              }}
                              {...props}
                            >
                              {codeString}
                            </SyntaxHighlighter>
                          </div>
                        );
                      },
                    }}
                  >
                    {block.text}
                  </ReactMarkdown>
                );
              }

              if (block.type === "command") {
                return <CommandResponse key={idx} text={block.text} />;
              }

              if (block.type === "muse") {
                return (
                  <MuseBlock
                    key={idx}
                    museType={block.museType}
                    text={block.text}
                  />
                );
              }

              if (block.type === "gm") {
                return <GmNote key={idx} text={block.text} />;
              }

              return null;
            }))}

            <GameTurnOutput turnActions={msg.metadata?.turn_actions} />

            <ToolResults results={msg.metadata?.tool_results} />

            {msg.metadata?.assets?.length > 0 && (
              <div className="message-assets">
                {[...msg.metadata.assets]
                  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
                  .map((asset) => (
                    <MessageAsset key={asset.asset_id} asset={asset} />
                  ))}
              </div>
            )}
          </div>

          {showTtsControls && (
            <TTSController
              msg={msg}
              audioControls={audioControls}
              effectiveRole={effectiveRole}
              connecting={connecting}
              presentation={presentation}
            />
          )}

          {showMessageActions && (
            <MessageActions
              msg={msg}
              setMessages={setMessages}
              setThreadMessages={setThreadMessages}
              setAltMessages={setAltMessages}
              projects={projects}
              projectsLoading={projectsLoading}
              tagDialogOpen={tagDialogOpen}
              setTagDialogOpen={setTagDialogOpen}
              projectDialogOpen={projectDialogOpen}
              setProjectDialogOpen={setProjectDialogOpen}
              mode={mode}
              onReturnToThisMoment={onReturnToThisMoment}
              multiSelectEnabled={multiSelectEnabled}
              isSelected={isSelected}
              onToggleSelect={onToggleSelect}
              threads={threads}
              setShowSingleThreadPanel={setShowSingleThreadPanel}
              setThreadPanelOpen={setThreadPanelOpen}
              showSingleThreadPanel={showSingleThreadPanel}
              handleCreateThread={handleCreateThread}
              handleJoinThread={handleJoinThread}
              handleLeaveThread={handleLeaveThread}
              clearSelectionAndExit={clearSelectionAndExit}
            />
          )}
        </div>

        <div className="flex flex-wrap gap-1 mt-1 ml-2">
          {inProject && projectMap.projects[inProject] && (
            <span className="bg-purple-800 text-xs text-purple-100 px-2 py-0.5 rounded-full flex items-center gap-1">
              <BookMarked size={14} className="inline" />
              <span className="font-semibold">
                {projectMap.projects[inProject].name || "Project"}
              </span>
            </span>
          )}
          {userTags.map((tag) => (
            <span
              key={tag}
              className="bg-purple-800 text-xs text-purple-100 px-2 py-0.5 rounded-full"
            >
              #{tag}
            </span>
          ))}
          {isRemembered && (
            <span className="bg-neutral-700 text-xs text-purple-300 px-2 py-0.5 rounded-full flex items-center gap-1">
              <MessageCircleHeart size={14} className="inline" /> Highlighted
            </span>
          )}
          {isPrivate && (
            <span className="bg-neutral-700 text-xs text-purple-300 px-2 py-0.5 rounded-full flex items-center gap-1">
              <EyeOff size={14} className="inline" /> Private
            </span>
          )}
          {isHidden && (
            <span className="bg-neutral-700 text-xs text-purple-300 px-2 py-0.5 rounded-full flex items-center gap-1">
              <EyeOff size={14} className="inline" /> Hidden
            </span>
          )}
          {isDeleted && (
            <span className="bg-neutral-700 text-xs text-purple-300 px-2 py-0.5 rounded-full flex items-center gap-1">
              <MessageCircleOff size={14} className="inline" /> Forgotten
            </span>
          )}
        </div>
      </div>
    </div>
  );
}));

export default MessageItem;