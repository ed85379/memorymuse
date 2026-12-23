"use client";

import { useEffect, useState } from "react";

const EMPTY_ORCHESTRATION = {
  schema_version: 1,
  connections: [],
  lanes: {
    default: null,
    heavy: null,
    utility: null,
  },
};

function makeEmptyForm() {
  return {
    name: "",
    provider_id: "",
    transport_id: "",
    base_url: "",
    auth_type: "api_key",
    api_key: "",
    enabled_model_ids: [],
    custom_models: [],
  };
}

function connectionToForm(connection) {
  return {
    name: connection.name || "",
    provider_id: connection.provider_id || "",
    transport_id: connection.transport_id || "",
    base_url: connection.base_url || "",
    auth_type: connection.auth?.type || "api_key",
    api_key: connection.auth?.api_key || "",
    enabled_model_ids: connection.enabled_model_ids || [],
    custom_models: connection.custom_models || [],
  };
}

function getProvider(catalog, providerId) {
  return catalog?.providers?.find(provider => provider.id === providerId);
}

function getTransport(provider, transportId) {
  return provider?.transports?.find(transport => transport.id === transportId);
}

function connectionPayload(form) {
  return {
    name: form.name.trim(),
    provider_id: form.provider_id,
    transport_id: form.transport_id,
    base_url: form.base_url.trim() || null,
    auth: {
      type: form.auth_type,
      ...(form.auth_type === "api_key"
        ? { api_key: form.api_key }
        : {}),
    },
    enabled_model_ids: form.enabled_model_ids,
    custom_models: form.custom_models,
  };
}

function ConnectionEditor({
  catalog,
  initialConnection,
  onCancel,
  onSaved,
}) {
  const [form, setForm] = useState(
    initialConnection
      ? connectionToForm(initialConnection)
      : makeEmptyForm()
  );
  const [showApiKey, setShowApiKey] = useState(false);
  const [customLabel, setCustomLabel] = useState("");
  const [customModelId, setCustomModelId] = useState("");
  const [customProfileBasis, setCustomProfileBasis] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const provider = getProvider(catalog, form.provider_id);
  const transport = getTransport(provider, form.transport_id);
  const builtInModels = transport?.models || [];


  const setProvider = providerId => {
    const nextProvider = getProvider(catalog, providerId);
    const firstTransport = nextProvider?.transports?.[0];

    setForm(previous => ({
      ...previous,
      provider_id: providerId,
      transport_id: firstTransport?.id || "",
      base_url: "",
      enabled_model_ids: (firstTransport?.models || []).map(
        model => model.id
      ),
      custom_models: [],
    }));

    setCustomProfileBasis("");
  };

  const setTransport = transportId => {
    const nextTransport = getTransport(provider, transportId);

    setForm(previous => ({
      ...previous,
      transport_id: transportId,
      enabled_model_ids: (nextTransport?.models || []).map(
        model => model.id
      ),
      custom_models: [],
    }));

    setCustomProfileBasis("");
  };

  const toggleModel = modelId => {
    setForm(previous => {
      const enabled = new Set(previous.enabled_model_ids);

      if (enabled.has(modelId)) {
        enabled.delete(modelId);
      } else {
        enabled.add(modelId);
      }

      return {
        ...previous,
        enabled_model_ids: [...enabled],
      };
    });
  };

  const addCustomModel = () => {
    const apiModelId = customModelId.trim();

    if (!apiModelId) return;

    const customModel = {
      id: `custom_${crypto.randomUUID()}`,
      label: customLabel.trim() || apiModelId,
      api_model_id: apiModelId,
      profile_basis_model_id: customProfileBasis || null,
    };

    setForm(previous => ({
      ...previous,
      custom_models: [...previous.custom_models, customModel],
      enabled_model_ids: [
        ...new Set([...previous.enabled_model_ids, customModel.id]),
      ],
    }));

    setCustomLabel("");
    setCustomModelId("");
  };

  const removeCustomModel = customModelId => {
    setForm(previous => ({
      ...previous,
      custom_models: previous.custom_models.filter(
        model => model.id !== customModelId
      ),
      enabled_model_ids: previous.enabled_model_ids.filter(
        id => id !== customModelId
      ),
    }));
  };

  const saveConnection = async event => {
    event.preventDefault();
    setError("");

    if (!form.name.trim()) {
      setError("Connection name is required.");
      return;
    }

    if (!form.provider_id || !form.transport_id) {
      setError("Choose a provider and transport.");
      return;
    }

    if (
      form.auth_type === "api_key" &&
      !form.api_key.trim() &&
      !initialConnection?.auth?.api_key
    ) {
      setError("An API key is required for this connection.");
      return;
    }

    setSaving(true);

    try {
      const isEditing = Boolean(initialConnection?.id);
      const url = isEditing
        ? `/api/config/llm-orchestration/connections/${initialConnection.id}`
        : "/api/config/llm-orchestration/connections";

      const response = await fetch(url, {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(connectionPayload(form)),
      });

      if (!response.ok) {
        const detail = await response.text();
        throw new Error(detail || "Could not save connection.");
      }

      const savedConnection = await response.json();
      onSaved(savedConnection);
    } catch (err) {
      setError(err.message || "Could not save connection.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={saveConnection}
      className="mt-4 rounded-lg border border-purple-800/60 bg-neutral-950 p-4 space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-medium text-purple-200">
            {initialConnection ? "Edit LLM connection" : "Add LLM connection"}
          </div>
          <div className="text-xs text-neutral-500">
            A named connection holds one provider endpoint and credential.
          </div>
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="text-xs text-neutral-400 hover:text-white"
        >
          Cancel
        </button>
      </div>

      <div>
        <label className="block text-xs text-neutral-400 mb-1">
          Connection name
        </label>
        <input
          className="w-full bg-neutral-800 text-white rounded p-2 text-sm border border-neutral-700"
          value={form.name}
          onChange={event =>
            setForm(previous => ({
              ...previous,
              name: event.target.value,
            }))
          }
          placeholder="OpenAI — MemoryMuse"
        />
      </div>

      <div>
        <label className="block text-xs text-neutral-400 mb-1">
          Provider
        </label>
        <select
          className="w-full bg-neutral-800 text-white rounded p-2 text-sm border border-neutral-700"
          value={form.provider_id}
          onChange={event => setProvider(event.target.value)}
        >
          <option value="">Select provider…</option>
          {(catalog?.providers || []).map(providerOption => (
            <option key={providerOption.id} value={providerOption.id}>
              {providerOption.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-xs text-neutral-400 mb-1">
          Transport
        </label>
        <select
          className="w-full bg-neutral-800 text-white rounded p-2 text-sm border border-neutral-700"
          value={form.transport_id}
          disabled={!provider}
          onChange={event => setTransport(event.target.value)}
        >
          <option value="">Select transport…</option>
          {(provider?.transports || []).map(transportOption => (
            <option key={transportOption.id} value={transportOption.id}>
              {transportOption.label}
            </option>
          ))}
        </select>
      </div>

      {provider?.requires_base_url && (
        <div>
          <label className="block text-xs text-neutral-400 mb-1">
            Base URL
          </label>
          <input
            className="w-full bg-neutral-800 text-white rounded p-2 text-sm border border-neutral-700"
            value={form.base_url}
            onChange={event =>
              setForm(previous => ({
                ...previous,
                base_url: event.target.value,
              }))
            }
            placeholder="http://localhost:8080/v1"
          />
        </div>
      )}

      <div>
        <label className="block text-xs text-neutral-400 mb-1">
          Authentication
        </label>
        <select
          className="w-full bg-neutral-800 text-white rounded p-2 text-sm border border-neutral-700"
          value={form.auth_type}
          onChange={event =>
            setForm(previous => ({
              ...previous,
              auth_type: event.target.value,
            }))
          }
        >
          {(transport?.auth_types || ["api_key"]).map(authType => (
            <option key={authType} value={authType}>
              {authType === "api_key" ? "API key" : "None"}
            </option>
          ))}
        </select>
      </div>

      {form.auth_type === "api_key" && (
        <div>
          <label className="block text-xs text-neutral-400 mb-1">
            API key
          </label>

          <div className="flex gap-2">
            <input
              type={showApiKey ? "text" : "password"}
              className="min-w-0 flex-1 bg-neutral-800 text-white rounded p-2 text-sm border border-neutral-700"
              value={form.api_key}
              onChange={event =>
                setForm(previous => ({
                  ...previous,
                  api_key: event.target.value,
                }))
              }
              placeholder="API key"
            />

            <button
              type="button"
              onClick={() => setShowApiKey(value => !value)}
              className="px-2 py-1 text-xs rounded border border-neutral-600 text-neutral-300"
            >
              {showApiKey ? "Hide" : "Show"}
            </button>
          </div>
        </div>
      )}

      <details className="rounded border border-neutral-800 bg-neutral-900 p-3">
        <summary className="cursor-pointer text-sm text-purple-200">
          Manage available models
          <span className="ml-2 text-xs text-neutral-500">
            ({form.enabled_model_ids.length} enabled)
          </span>
        </summary>

        <div className="mt-3 space-y-2">
          {builtInModels.length === 0 && (
            <div className="text-xs text-neutral-500">
              This provider/transport has no built-in catalog models. Add one
              below.
            </div>
          )}

          {builtInModels.map(model => (
            <label
              key={model.id}
              className="flex items-center gap-2 text-sm text-neutral-200"
            >
              <input
                type="checkbox"
                checked={form.enabled_model_ids.includes(model.id)}
                onChange={() => toggleModel(model.id)}
              />
              {model.label}
              <span className="text-xs text-neutral-500">
                {model.api_model_id}
              </span>
            </label>
          ))}

          {form.custom_models.length > 0 && (
            <>
              <div className="pt-2 text-xs font-medium uppercase tracking-wide text-neutral-500">
                Custom models
              </div>

              {form.custom_models.map(model => (
                <div
                  key={model.id}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <label className="flex items-center gap-2 text-neutral-200">
                    <input
                      type="checkbox"
                      checked={form.enabled_model_ids.includes(model.id)}
                      onChange={() => toggleModel(model.id)}
                    />
                    <span>
                      {model.label}
                      <span className="ml-2 text-xs text-neutral-500">
                        {model.api_model_id}
                      </span>
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={() => removeCustomModel(model.id)}
                    className="text-xs text-red-400 hover:text-red-300"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </>
          )}

          <div className="mt-3 border-t border-neutral-800 pt-3 space-y-2">
            <div className="text-xs font-medium text-purple-200">
              Add custom model
            </div>

            <input
              className="w-full bg-neutral-800 text-white rounded p-2 text-sm border border-neutral-700"
              value={customModelId}
              onChange={event => setCustomModelId(event.target.value)}
              placeholder="API model ID, e.g. gpt-6.3-sol"
            />

            <input
              className="w-full bg-neutral-800 text-white rounded p-2 text-sm border border-neutral-700"
              value={customLabel}
              onChange={event => setCustomLabel(event.target.value)}
              placeholder="Display label (optional)"
            />

            <select
              className="w-full bg-neutral-800 text-white rounded p-2 text-sm border border-neutral-700"
              value={customProfileBasis}
              onChange={event => setCustomProfileBasis(event.target.value)}
            >
              <option value="">Profile basis: none yet</option>
              {builtInModels.map(model => (
                <option key={model.id} value={model.id}>
                  Compatible with {model.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={addCustomModel}
              disabled={!customModelId.trim()}
              className="rounded bg-neutral-700 px-3 py-1.5 text-xs text-white hover:bg-neutral-600 disabled:opacity-40"
            >
              Add custom model
            </button>
          </div>
        </div>
      </details>

      {error && <div className="text-xs text-red-400">{error}</div>}

      <button
        type="submit"
        disabled={saving}
        className="rounded bg-purple-700 px-3 py-2 text-sm text-white hover:bg-purple-600 disabled:opacity-50"
      >
        {saving ? "Saving…" : "Save connection"}
      </button>
    </form>
  );
}

const LANE_META = [
  {
    id: "default",
    label: "Default",
    description: "Everyday conversation",
  },
  {
    id: "heavy",
    label: "Heavy",
    description: "Complex reasoning and long-form work",
  },
  {
    id: "utility",
    label: "Utility",
    description: "Economical background and lightweight tasks",
  },
];

function normalizeLanes(lanes) {
  return {
    default: lanes?.default || null,
    heavy: lanes?.heavy || null,
    utility: lanes?.utility || null,
  };
}

function getConnectionById(connections, connectionId) {
  return connections.find(
    connection => connection.id === connectionId
  );
}

function getEnabledModelOptions(catalog, connection) {
  if (!connection) return [];

  const provider = getProvider(
    catalog,
    connection.provider_id
  );

  const transport = getTransport(
    provider,
    connection.transport_id
  );

  const builtInModels = new Map(
    (transport?.models || []).map(model => [
      model.id,
      model,
    ])
  );

  const customModels = new Map(
    (connection.custom_models || []).map(model => [
      model.id,
      model,
    ])
  );

  return (connection.enabled_model_ids || [])
    .map(modelId => {
      const model =
        builtInModels.get(modelId) ||
        customModels.get(modelId);

      if (!model) return null;

      return {
        id: model.id,
        label: model.label,
        apiModelId: model.api_model_id,
      };
    })
    .filter(Boolean);
}

function LaneRow({
  lane,
  laneMeta,
  connections,
  catalog,
  onChange,
}) {
  const selectedConnection = getConnectionById(
    connections,
    lane?.connection_id
  );

  const modelOptions = getEnabledModelOptions(
    catalog,
    selectedConnection
  );

  const connectionId = lane?.connection_id || "";
  const modelId = lane?.model_id || "";

  return (
    <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-3">
      <div className="mb-3">
        <div className="text-sm font-medium text-neutral-100">
          {laneMeta.label}
        </div>

        <div className="mt-0.5 text-xs text-neutral-500">
          {laneMeta.description}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs text-neutral-400">
            Connection
          </label>

          <select
            className="w-full rounded border border-neutral-700 bg-neutral-800 p-2 text-sm text-white"
            value={connectionId}
            onChange={event => {
              const nextConnectionId = event.target.value;

              if (!nextConnectionId) {
                onChange(null);
                return;
              }

              onChange({
                connection_id: nextConnectionId,
                model_id: "",
              });
            }}
          >
            <option value="">Not assigned</option>

            {connections.map(connection => {
              const enabledCount = (
                connection.enabled_model_ids || []
              ).length;

              return (
                <option
                  key={connection.id}
                  value={connection.id}
                >
                  {connection.name} ({enabledCount} enabled)
                </option>
              );
            })}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs text-neutral-400">
            Model
          </label>

          <select
            className="w-full rounded border border-neutral-700 bg-neutral-800 p-2 text-sm text-white disabled:cursor-not-allowed disabled:opacity-50"
            value={modelId}
            disabled={
              !connectionId ||
              modelOptions.length === 0
            }
            onChange={event => {
              onChange({
                connection_id: connectionId,
                model_id: event.target.value,
              });
            }}
          >
            {!connectionId ? (
              <option value="">
                Choose a connection first…
              </option>
            ) : modelOptions.length === 0 ? (
              <option value="">
                No enabled models on this connection
              </option>
            ) : (
              <>
                <option value="">Choose model…</option>

                {modelOptions.map(model => (
                  <option
                    key={model.id}
                    value={model.id}
                  >
                    {model.label} — {model.apiModelId}
                  </option>
                ))}
              </>
            )}
          </select>
        </div>
      </div>
    </div>
  );
}

function ModelLanes({
  catalog,
  orchestration,
  onSaved,
}) {
  const connections = orchestration.connections || [];

  const [lanes, setLanes] = useState(() =>
    normalizeLanes(orchestration.lanes)
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setLanes(normalizeLanes(orchestration.lanes));
  }, [orchestration]);

  const setLane = (laneName, nextLane) => {
    setLanes(previous => ({
      ...previous,
      [laneName]: nextLane,
    }));
  };

  const saveLanes = async () => {
    setSaving(true);
    setError("");

    try {
      const response = await fetch(
        "/api/config/llm-orchestration/lanes",
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ lanes }),
        }
      );

      if (!response.ok) {
        const detail = await response.text();

        throw new Error(
          detail || "Could not save model lanes."
        );
      }

      await onSaved();
    } catch (err) {
      setError(
        err.message || "Could not save model lanes."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="border-t border-neutral-800 pt-5">
      <div className="mb-4">
        <div className="text-sm font-medium text-purple-200">
          Model lanes
        </div>

        <div className="mt-1 text-xs text-neutral-500">
          Each lane selects one configured connection, then
          one enabled model available through it.
        </div>
      </div>

      {connections.length === 0 ? (
        <div className="rounded-lg border border-dashed border-neutral-700 bg-neutral-950 p-4 text-sm text-neutral-400">
          Add a provider connection before assigning model
          lanes.
        </div>
      ) : (
        <div className="space-y-3">
          {LANE_META.map(laneMeta => (
            <LaneRow
              key={laneMeta.id}
              lane={lanes[laneMeta.id]}
              laneMeta={laneMeta}
              connections={connections}
              catalog={catalog}
              onChange={nextLane =>
                setLane(laneMeta.id, nextLane)
              }
            />
          ))}

          {error && (
            <div className="rounded border border-red-900 bg-red-950/40 p-2 text-xs text-red-300">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={saveLanes}
            disabled={saving}
            className="rounded bg-purple-700 px-3 py-2 text-sm text-white hover:bg-purple-600 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save model lanes"}
          </button>
        </div>
      )}
    </div>
  );
}

export default function LLMOrchestrationSection() {
  const [catalog, setCatalog] = useState(null);
  const [orchestration, setOrchestration] = useState(EMPTY_ORCHESTRATION);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingConnection, setEditingConnection] = useState(null);
  const [addingConnection, setAddingConnection] = useState(false);

  const load = async () => {
    setLoading(true);
    setError("");

    try {
      const [catalogResponse, configResponse] = await Promise.all([
        fetch("/api/config/llm-orchestration/catalog"),
        fetch("/api/config/llm-orchestration"),
      ]);

      if (!catalogResponse.ok || !configResponse.ok) {
        throw new Error("Could not load LLM orchestration settings.");
      }

      setCatalog(await catalogResponse.json());
      setOrchestration(await configResponse.json());
    } catch (err) {
      setError(err.message || "Could not load LLM orchestration settings.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const deleteConnection = async connection => {
    const confirmed = window.confirm(
      `Delete the connection “${connection.name}”?`
    );

    if (!confirmed) return;

    try {
      const response = await fetch(
        `/api/config/llm-orchestration/connections/${connection.id}`,
        { method: "DELETE" }
      );

      if (!response.ok) {
        const detail = await response.text();
        throw new Error(detail || "Could not delete connection.");
      }

      await load();
    } catch (err) {
      setError(err.message || "Could not delete connection.");
    }
  };

  const providerLabel = providerId =>
    getProvider(catalog, providerId)?.label || providerId;

  const transportLabel = (providerId, transportId) =>
    getTransport(getProvider(catalog, providerId), transportId)?.label ||
    transportId;

  if (loading) {
    return <div className="text-sm text-neutral-400">Loading LLM connections…</div>;
  }

  return (
    <div className="bg-neutral-900 rounded-xl shadow border border-purple-900/40 p-5">
      <div className="space-y-4">
        <div>
          <div className="text-sm font-medium text-purple-200">
            Provider connections
          </div>
          <div className="mt-1 text-xs text-neutral-500">
            Connections hold provider credentials and endpoint details. The
            model lanes below choose which enabled connection/model pair fills
            each role.
          </div>
        </div>

        {error && (
          <div className="rounded border border-red-900 bg-red-950/40 p-2 text-xs text-red-300">
            {error}
          </div>
        )}

        {orchestration.connections?.length === 0 ? (
          <div className="rounded-lg border border-dashed border-neutral-700 bg-neutral-950 p-4 text-sm text-neutral-400">
            No LLM connections configured yet.
            <div className="mt-1 text-xs text-neutral-500">
              Add one to begin defining how this MemoryMuse instance reaches a
              model.
            </div>
          </div>
        ) : (
          <div className="divide-y divide-neutral-800 rounded border border-neutral-800">
            {orchestration.connections.map(connection => (
              <div
                key={connection.id}
                className="flex items-center justify-between gap-4 p-3"
              >
                <div className="min-w-0">
                  <div className="text-sm text-neutral-100">
                    {connection.name}
                  </div>
                  <div className="mt-0.5 text-xs text-neutral-500">
                    {providerLabel(connection.provider_id)} ·{" "}
                    {transportLabel(
                      connection.provider_id,
                      connection.transport_id
                    )}{" "}
                    · {connection.auth?.type === "api_key" ? "API key" : "No auth"}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setAddingConnection(false);
                      setEditingConnection(connection);
                    }}
                    className="text-xs text-purple-300 hover:text-purple-100"
                  >
                    Edit
                  </button>

                  <button
                    type="button"
                    onClick={() => deleteConnection(connection)}
                    className="text-xs text-red-400 hover:text-red-300"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {!addingConnection && !editingConnection && (
          <button
            type="button"
            onClick={() => setAddingConnection(true)}
            className="rounded bg-purple-700 px-3 py-2 text-sm text-white hover:bg-purple-600"
          >
            + Add connection
          </button>
        )}

        {(addingConnection || editingConnection) && (
          <ConnectionEditor
            key={editingConnection?.id || "new-connection"}
            catalog={catalog}
            initialConnection={editingConnection}
            onCancel={() => {
              setAddingConnection(false);
              setEditingConnection(null);
            }}
            onSaved={async () => {
              setAddingConnection(false);
              setEditingConnection(null);
              await load();
            }}
          />
        )}
        <ModelLanes
          catalog={catalog}
          orchestration={orchestration}
          onSaved={load}
        />
      </div>
    </div>
  );
}