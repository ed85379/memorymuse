"use client";

import {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  ArrowDown,
  ArrowUp,
  Clapperboard,
  LoaderCircle,
  Trash2,
  X,
} from "lucide-react";

import {
  updateThread,
  upsertThreadInState,
} from "@/utils/threadActions";

const SCENE_STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "complete", label: "Complete" },
];

const SCENE_FIELD_OPTIONS = [
  { key: "setting", label: "Setting", nsfwOnly: false },
  { key: "location", label: "Location", nsfwOnly: false },
  { key: "time", label: "Time", nsfwOnly: false },
  { key: "characters", label: "Characters", nsfwOnly: false },
  { key: "point_of_view", label: "Point of View", nsfwOnly: false },
  { key: "tone", label: "Tone", nsfwOnly: false },
  { key: "genre", label: "Genre", nsfwOnly: false },
  {
    key: "opening_situation",
    label: "Opening Situation",
    nsfwOnly: false,
  },
  {
    key: "relationship_context",
    label: "Relationship Context",
    nsfwOnly: false,
  },
  { key: "stakes", label: "Stakes", nsfwOnly: false },
  { key: "conflict", label: "Conflict", nsfwOnly: false },
  { key: "boundaries", label: "Boundaries", nsfwOnly: false },
  {
    key: "continuity_notes",
    label: "Continuity Notes",
    nsfwOnly: false,
  },
  {
    key: "desired_pacing",
    label: "Desired Pacing",
    nsfwOnly: false,
  },
  { key: "image_style", label: "Image Style", nsfwOnly: false },

  {
    key: "desire_dynamic",
    label: "Desire Dynamic",
    nsfwOnly: true,
  },
  {
    key: "explicitness_level",
    label: "Explicitness Level",
    nsfwOnly: true,
  },
  {
    key: "sexual_boundaries",
    label: "Sexual Boundaries",
    nsfwOnly: true,
  },
  { key: "hard_limits", label: "Hard Limits", nsfwOnly: true },
  {
    key: "kinks_interests",
    label: "Kinks / Interests",
    nsfwOnly: true,
  },
  {
    key: "power_dynamic",
    label: "Power Dynamic",
    nsfwOnly: true,
  },
  {
    key: "aftercare_tone",
    label: "Aftercare Tone",
    nsfwOnly: true,
  },
  {
    key: "language_style",
    label: "Language Style",
    nsfwOnly: true,
  },
];

function getSceneFieldLabel(key) {
  return (
    SCENE_FIELD_OPTIONS.find(
      (option) => option.key === key
    )?.label || key
  );
}

function makeFieldId() {
  if (
    typeof crypto !== "undefined" &&
    crypto.randomUUID
  ) {
    return crypto.randomUUID();
  }

  return `field_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2)}`;
}

function normalizeScene(scene) {
  return {
    premise: scene?.premise || "",
    nsfw: Boolean(scene?.nsfw),
    status: scene?.status || "active",
    fields: Array.isArray(scene?.fields)
      ? scene.fields.map((field) => ({
          id: field.id || makeFieldId(),
          key: field.key || "",
          value: field.value || "",
        }))
      : [],
    // Desktop preserves this even though it does not currently
    // expose an editable override UI. Mobile should do the same.
    instructions: scene?.instructions ?? null,
  };
}

export default function MobileSceneSetup({
  open,
  thread,
  setThreads,
  onClose,
}) {
  const [sceneDraft, setSceneDraft] = useState(() =>
    normalizeScene(thread?.scene)
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) {
      return;
    }

    setSceneDraft(normalizeScene(thread?.scene));
    setError("");
  }, [open, thread?.thread_id]);

  const selectedKeys = useMemo(
    () =>
      new Set(
        sceneDraft.fields
          .map((field) => field.key)
          .filter(Boolean)
      ),
    [sceneDraft.fields]
  );

  const availableFieldOptions = useMemo(
    () =>
      SCENE_FIELD_OPTIONS.filter((option) => {
        if (option.nsfwOnly && !sceneDraft.nsfw) {
          return false;
        }

        return !selectedKeys.has(option.key);
      }),
    [sceneDraft.nsfw, selectedKeys]
  );

  function updateSceneDraft(patch) {
    setSceneDraft((previous) => ({
      ...previous,
      ...patch,
    }));
  }

  function updateField(fieldId, patch) {
    setSceneDraft((previous) => ({
      ...previous,
      fields: previous.fields.map((field) =>
        field.id === fieldId
          ? { ...field, ...patch }
          : field
      ),
    }));
  }

  function addField(key) {
    if (!key) {
      return;
    }

    setSceneDraft((previous) => {
      if (
        previous.fields.some(
          (field) => field.key === key
        )
      ) {
        return previous;
      }

      return {
        ...previous,
        fields: [
          ...previous.fields,
          {
            id: makeFieldId(),
            key,
            value: "",
          },
        ],
      };
    });
  }

  function removeField(fieldId) {
    setSceneDraft((previous) => ({
      ...previous,
      fields: previous.fields.filter(
        (field) => field.id !== fieldId
      ),
    }));
  }

  function moveField(fieldId, direction) {
    setSceneDraft((previous) => {
      const index = previous.fields.findIndex(
        (field) => field.id === fieldId
      );

      if (index === -1) {
        return previous;
      }

      const nextIndex = index + direction;

      if (
        nextIndex < 0 ||
        nextIndex >= previous.fields.length
      ) {
        return previous;
      }

      const fields = [...previous.fields];
      const [field] = fields.splice(index, 1);

      fields.splice(nextIndex, 0, field);

      return {
        ...previous,
        fields,
      };
    });
  }

  async function handleSave() {
    if (!thread || saving) {
      return;
    }

    setSaving(true);
    setError("");

    try {
      const cleanedScene = {
        premise: sceneDraft.premise || "",
        nsfw: Boolean(sceneDraft.nsfw),
        status: sceneDraft.status || "active",
        fields: sceneDraft.fields
          .filter((field) => field.key)
          .map((field) => ({
            id: field.id || makeFieldId(),
            key: field.key,
            value: field.value || "",
          })),
        instructions: sceneDraft.instructions ?? null,
      };

      const updated = await updateThread(thread.thread_id, {
        scene: cleanedScene,
      });

      upsertThreadInState(setThreads, updated);
      onClose();
    } catch (saveError) {
      console.error(
        "Failed to update mobile scene setup:",
        saveError
      );

      setError(
        saveError.message ||
          "Failed to save this scene’s setup."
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
      aria-labelledby="mobile-scene-setup-title"
    >
      <section className="flex max-h-[92dvh] w-full flex-col rounded-t-2xl border border-neutral-700 bg-neutral-950 shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-neutral-800 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <Clapperboard className="h-5 w-5 shrink-0 text-purple-300" />

            <div className="min-w-0">
              <h2
                id="mobile-scene-setup-title"
                className="text-base font-semibold text-purple-100"
              >
                Scene Setup
              </h2>

              <p className="mt-0.5 truncate text-xs text-neutral-500">
                {thread.title || "Untitled scene"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-700 text-neutral-400 transition hover:border-neutral-500 hover:text-neutral-100 disabled:cursor-wait disabled:opacity-50"
            aria-label="Close Scene Setup"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <div className="space-y-5">
            <section className="rounded-xl border border-purple-500/30 bg-purple-950/20 p-3">
              <label className="block">
                <span className="block text-sm font-medium text-neutral-200">
                  Premise
                </span>

                <span className="mt-1 block text-xs leading-relaxed text-neutral-500">
                  What is this scene? What room are we entering?
                </span>

                <textarea
                  value={sceneDraft.premise}
                  onChange={(event) => {
                    updateSceneDraft({
                      premise: event.target.value,
                    });
                  }}
                  rows={5}
                  disabled={saving}
                  placeholder="A rain-soaked meeting in a closed museum after midnight…"
                  className="mt-3 w-full resize-y rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-3 text-sm leading-relaxed text-neutral-100 outline-none placeholder:text-neutral-600 focus:border-purple-500 disabled:cursor-wait disabled:opacity-60"
                />
              </label>

              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
                <label className="flex items-center gap-2 text-sm text-neutral-300">
                  <input
                    type="checkbox"
                    checked={sceneDraft.nsfw}
                    onChange={(event) => {
                      updateSceneDraft({
                        nsfw: event.target.checked,
                      });
                    }}
                    disabled={saving}
                    className="accent-purple-500"
                  />
                  NSFW / adult scene
                </label>

                <label className="flex items-center gap-2 text-sm text-neutral-300">
                  <span className="text-xs text-neutral-500">
                    Status
                  </span>

                  <select
                    value={sceneDraft.status}
                    onChange={(event) => {
                      updateSceneDraft({
                        status: event.target.value,
                      });
                    }}
                    disabled={saving}
                    className="rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-2 text-sm text-neutral-100 outline-none focus:border-purple-500 disabled:cursor-wait disabled:opacity-60"
                  >
                    {SCENE_STATUS_OPTIONS.map((option) => (
                      <option
                        key={option.value}
                        value={option.value}
                      >
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>

            <section className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-300">
                    Scene Fields
                  </h3>

                  <p className="mt-1 text-xs leading-relaxed text-neutral-500">
                    Add only the structured context this particular
                    scene actually needs.
                  </p>
                </div>

                <select
                  value=""
                  onChange={(event) => {
                    addField(event.target.value);
                    event.target.value = "";
                  }}
                  disabled={
                    saving ||
                    availableFieldOptions.length === 0
                  }
                  className="shrink-0 rounded-lg border border-neutral-700 bg-neutral-950 px-2.5 py-2 text-xs text-neutral-100 outline-none focus:border-purple-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <option value="">Add field…</option>

                  {availableFieldOptions.map((option) => (
                    <option
                      key={option.key}
                      value={option.key}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-4 space-y-3">
                {sceneDraft.fields.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-neutral-700 px-3 py-4 text-sm text-neutral-500">
                    No extra scene fields yet.
                  </div>
                ) : (
                  sceneDraft.fields.map((field, index) => (
                    <div
                      key={field.id}
                      className="rounded-lg border border-neutral-800 bg-neutral-950 p-3"
                    >
                      <div className="mb-2 flex items-start justify-between gap-3">
                        <div className="min-w-0 text-sm font-medium text-neutral-200">
                          {getSceneFieldLabel(field.key)}
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              moveField(field.id, -1);
                            }}
                            disabled={saving || index === 0}
                            className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-400 transition hover:bg-neutral-800 hover:text-neutral-100 disabled:cursor-not-allowed disabled:opacity-30"
                            aria-label={`Move ${getSceneFieldLabel(
                              field.key
                            )} up`}
                            title="Move up"
                          >
                            <ArrowUp className="h-4 w-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              moveField(field.id, 1);
                            }}
                            disabled={
                              saving ||
                              index ===
                                sceneDraft.fields.length - 1
                            }
                            className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-400 transition hover:bg-neutral-800 hover:text-neutral-100 disabled:cursor-not-allowed disabled:opacity-30"
                            aria-label={`Move ${getSceneFieldLabel(
                              field.key
                            )} down`}
                            title="Move down"
                          >
                            <ArrowDown className="h-4 w-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              removeField(field.id);
                            }}
                            disabled={saving}
                            className="flex h-8 w-8 items-center justify-center rounded-md text-red-300 transition hover:bg-red-950/40 hover:text-red-200 disabled:cursor-wait disabled:opacity-50"
                            aria-label={`Remove ${getSceneFieldLabel(
                              field.key
                            )}`}
                            title="Remove field"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <textarea
                        value={field.value}
                        onChange={(event) => {
                          updateField(field.id, {
                            value: event.target.value,
                          });
                        }}
                        rows={4}
                        disabled={saving}
                        placeholder={`Enter ${getSceneFieldLabel(
                          field.key
                        ).toLowerCase()}…`}
                        className="w-full resize-y rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2.5 text-sm leading-relaxed text-neutral-100 outline-none placeholder:text-neutral-600 focus:border-purple-500 disabled:cursor-wait disabled:opacity-60"
                      />
                    </div>
                  ))
                )}
              </div>
            </section>

            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-950/20 px-3 py-3 text-sm text-red-200">
                {error}
              </div>
            )}
          </div>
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