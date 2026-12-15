"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { LoaderCircle } from "lucide-react";

import { useConfig } from "@/hooks/ConfigContext";
import { useMainChatTransport } from "@/hooks/useMainChatTransport";
import { useProjects } from "@/hooks/useProjects";
import { useThreads } from "@/hooks/useThreads";
import { useAudioControls } from "@/hooks/useAudioControls";
import MobileComposer from "@/components/mobile/MobileComposer";
import MobileBulkActionBar from "@/components/mobile/MobileBulkActionBar";
import MobileBulkActionDrawer from "@/components/mobile/MobileBulkActionDrawer";
import MobileProjectsThreadsDrawer from "@/components/mobile/MobileProjectsThreadsDrawer";
import MobileThreadManager from "@/components/mobile/MobileThreadManager";
import MobileThreadSetup from "@/components/mobile/MobileThreadSetup";
import MobileSceneSetup from "@/components/mobile/MobileSceneSetup";
import { createThread } from "@/utils/threadActions";
import { handleMultiAction } from "@/utils/messageActions";
import MobileProjectControlPanel from "@/components/mobile/MobileProjectControlPanel";
import { updateUiStateForProject } from "@/utils/statesFunctions";
import MessageItem from "@/components/app/MessageItem";

const NOOP = () => {};

export default function MobileChatPage() {
  const {
    uiStates,
    uiStatesLoading,
    museProfile,
  } = useConfig();

  const audioControls = useAudioControls();

  const storedProjectId =
    uiStates?.projects?.project_id ?? "";

  const storedThreadId =
    uiStates?.threads?.open_thread_id ?? "";

  const {
    projects,
    projectsLoading,
    projectsError,
    selectedProjectId,
    activeProject,
    selectProject,
    clearProject,
    projectMap,
  } = useProjects({
    initialProjectId: storedProjectId,
    ready: !uiStatesLoading,
  });

  const {
    threads,
    setThreads,
    threadsLoading,
    threadsError,
    fetchThreads,
    activeThreadId,
    activeThread,
    selectThread,
    clearThread,
  } = useThreads({
    initialThreadId: storedThreadId,
    ready: !uiStatesLoading,
  });

  const [focus, setFocus] = useState(0.5);
  const [autoAssign, setAutoAssign] = useState(true);

  useEffect(() => {
    if (uiStatesLoading) {
      return;
    }

    const projectSettings = selectedProjectId
      ? uiStates?.projects?.per_project?.[
          selectedProjectId
        ] ?? {}
      : {};

    const defaultProjectSettings =
      uiStates?.projects?.default_project_settings ?? {};

    setFocus(
      typeof projectSettings.blend_ratio === "number"
        ? projectSettings.blend_ratio
        : typeof defaultProjectSettings.blend_ratio === "number"
        ? defaultProjectSettings.blend_ratio
        : 0.5
    );

    setAutoAssign(
      typeof projectSettings.auto_assign === "boolean"
        ? projectSettings.auto_assign
        : typeof defaultProjectSettings.auto_assign === "boolean"
        ? defaultProjectSettings.auto_assign
        : true
    );
  }, [selectedProjectId, uiStates, uiStatesLoading]);

  const museName =
    museProfile?.name?.[0]?.content ??
    museProfile?.name ??
    "Muse";

  const {
    messages,
    setMessages,
    threadMessages,
    setThreadMessages,
    connecting,
    thinking,
    status,
    loadingInitialMessages,
    submit,
  } = useMainChatTransport({
    projectId: selectedProjectId,
    threadId: activeThreadId,
    autoAssign,
    blendRatio: focus,
  });

  const [assets, setAssets] = useState([]);
  const [assetsLoading, setAssetsLoading] = useState(true);

  const [injectedAssets, setInjectedAssets] = useState([]);
  const [ephemeralFiles, setEphemeralFiles] = useState([]);

  const fetchAssets = useCallback(async () => {
    setAssetsLoading(true);

    try {
      const response = await fetch(
        "/api/assets/?lifecycle_status=available&injection_only=true"
      );

      if (!response.ok) {
        throw new Error(
          `Failed to load assets: HTTP ${response.status}`
        );
      }

      const data = await response.json();

      setAssets(
        data.assets || data.items || data.results || []
      );
    } catch (error) {
      console.error("Failed to load mobile assets:", error);
      setAssets([]);
    } finally {
      setAssetsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAssets();
  }, [fetchAssets]);

  const assetsByProjectId = useMemo(() => {
    const map = {};

    for (const asset of assets) {
      const assetId = asset.asset_id || asset._id;

      for (const projectId of asset.project_ids || []) {
        if (!map[projectId]) {
          map[projectId] = [];
        }

        map[projectId].push({
          id: assetId,
          name:
            asset.display_name ||
            asset.filename ||
            asset.name ||
            asset.original_filename ||
            assetId,
          size:
            asset.size_bytes ||
            asset.size ||
            asset.storage?.size,
          asset,
        });
      }
    }

    return map;
  }, [assets]);

  const assetsById = useMemo(() => {
    return Object.fromEntries(
      assets
        .map((asset) => {
          const assetId = asset.asset_id || asset._id;

          return assetId ? [assetId, asset] : null;
        })
        .filter(Boolean)
    );
  }, [assets]);

  // Match desktop behavior: changing projects clears the
  // current temporary/pinned-injection selection.
  useEffect(() => {
    setInjectedAssets([]);
  }, [selectedProjectId]);

  const [atBottom, setAtBottom] = useState(true);
  const [contextDrawerOpen, setContextDrawerOpen] =
    useState(false);
  const [threadManagerOpen, setThreadManagerOpen] =
    useState(false);
  const [projectControlOpen, setProjectControlOpen] =
    useState(false);
  const [threadSetupOpen, setThreadSetupOpen] =
    useState(false);
  const [sceneSetupOpen, setSceneSetupOpen] =
    useState(false);

  const [mobileSelectionMode, setMobileSelectionMode] =
    useState(false);

  const [selectedMessageIds, setSelectedMessageIds] =
    useState([]);

  const [bulkActionsOpen, setBulkActionsOpen] =
    useState(false);

  const [bulkActionPending, setBulkActionPending] =
    useState(false);

  const [bulkActionError, setBulkActionError] =
    useState("");

  const [managedThreadId, setManagedThreadId] =
    useState("");

  const messageScrollerRef = useRef(null);

  const visibleMessages = activeThreadId
    ? threadMessages
    : messages;

  const selectedCount = selectedMessageIds.length;

  const selectedMessages = useMemo(
    () =>
      visibleMessages.filter((message) =>
        selectedMessageIds.includes(message.message_id)
      ),
    [selectedMessageIds, visibleMessages]
  );

  const enterMobileSelectionMode = useCallback(
    (messageId) => {
      if (!messageId) {
        return;
      }

      setMobileSelectionMode(true);
      setSelectedMessageIds([messageId]);
      setBulkActionsOpen(false);
    },
    []
  );

  const toggleMobileSelectedMessage = useCallback(
    (messageId) => {
      if (!messageId) {
        return;
      }

      setSelectedMessageIds((previous) => {
        if (previous.includes(messageId)) {
          return previous.filter((id) => id !== messageId);
        }

        return [...previous, messageId];
      });
    },
    []
  );

  const cancelMobileSelectionMode = useCallback(() => {
    setMobileSelectionMode(false);
    setSelectedMessageIds([]);
    setBulkActionsOpen(false);
  }, []);

  const handleMobileBulkAction = useCallback(
    async (action, options = {}) => {
      if (!selectedMessageIds.length) {
        return false;
      }

      setBulkActionPending(true);
      setBulkActionError("");

      try {
        const applied = await handleMultiAction(
          setMessages,
          setThreadMessages,
          NOOP,
          selectedMessageIds,
          action,
          options
        );

        if (!applied) {
          throw new Error(
            "The selected messages could not be updated."
          );
        }

        return true;
      } catch (error) {
        console.error(
          "Mobile bulk message action failed:",
          error
        );

        setBulkActionError(
          error.message ||
            "The selected messages could not be updated."
        );

        return false;
      } finally {
        setBulkActionPending(false);
      }
    },
    [
      selectedMessageIds,
      setMessages,
      setThreadMessages,
    ]
  );

  const handleMobileCreateThreadAndAssign = useCallback(
    async (title) => {
      if (!selectedMessageIds.length) {
        return false;
      }

      setBulkActionPending(true);
      setBulkActionError("");

      try {
        // This deliberately creates the room without navigating
        // away from the current mobile conversation.
        const threadId = await createThread({
          setOpenThreadId: NOOP,
          setActiveTab: NOOP,
          updateThreadsState: NOOP,
          fetchThreads,
          title,
          setThreads,
        });

        if (!threadId) {
          throw new Error("The thread could not be created.");
        }

        const assigned = await handleMultiAction(
          setMessages,
          setThreadMessages,
          NOOP,
          selectedMessageIds,
          "add_threads",
          {
            thread_id: threadId,
          }
        );

        if (!assigned) {
          throw new Error(
            "The new thread was created, but the selected messages could not be added to it."
          );
        }

        return true;
      } catch (error) {
        console.error(
          "Create-and-assign mobile thread failed:",
          error
        );

        setBulkActionError(
          error.message ||
            "The thread could not be created."
        );

        return false;
      } finally {
        setBulkActionPending(false);
      }
    },
    [
      fetchThreads,
      selectedMessageIds,
      setMessages,
      setThreadMessages,
      setThreads,
    ]
  );

  // A selected working set belongs to one conversation view.
  // Never carry it from main Chat into a different thread.
  useEffect(() => {
    cancelMobileSelectionMode();
  }, [activeThreadId, cancelMobileSelectionMode]);

  // Once the working set is empty, there is nothing for the
  // drawer to operate on. Keep selection mode alive; close only
  // the action surface.
  useEffect(() => {
    if (selectedCount === 0) {
      setBulkActionsOpen(false);
    }
  }, [selectedCount]);

  const managedThread = managedThreadId
    ? threads.find(
        (thread) => thread.thread_id === managedThreadId
      ) ?? null
    : null;

  useEffect(() => {
    if (!atBottom) {
      return;
    }

    const scroller = messageScrollerRef.current;

    if (!scroller) {
      return;
    }

    scroller.scrollTo({
      top: scroller.scrollHeight,
      behavior: "smooth",
    });
  }, [atBottom, thinking, visibleMessages.length]);

  function handleScroll(event) {
    const { scrollTop, scrollHeight, clientHeight } =
      event.currentTarget;

    setAtBottom(scrollTop + clientHeight >= scrollHeight - 24);
  }

  function openManagedThreadSetup(threadId) {
    const thread = threads.find(
      (candidate) => candidate.thread_id === threadId
    );

    if (!thread) {
      return;
    }

    setManagedThreadId(threadId);
    setThreadManagerOpen(false);

    // Defensive reset: the manager always opens exactly one
    // setup surface, never a stack of sheets.
    setThreadSetupOpen(false);
    setSceneSetupOpen(false);

    if (thread.type === "scene") {
      setSceneSetupOpen(true);
      return;
    }

    setThreadSetupOpen(true);
  }

  function closeThreadSetup() {
    setThreadSetupOpen(false);
    setManagedThreadId("");
  }

  function closeSceneSetup() {
    setSceneSetupOpen(false);
    setManagedThreadId("");
  }

  async function handleCreateMobileThread({
    title,
    type,
  }) {
    const threadId = await createThread({
      // createThread already knows how to POST, optimistically
      // update the catalog, refresh it, and return the new ID.
      setOpenThreadId: selectThread,

      // Desktop uses this to switch tabs. Mobile has one chat
      // river, so thread selection is the only meaningful action.
      setActiveTab: NOOP,

      // selectThread already persists open_thread_id.
      updateThreadsState: NOOP,

      fetchThreads,
      title,
      setThreads,
      type,
    });

    return Boolean(threadId);
  }

  const handleFocusChange = useCallback(
    (nextFocus) => {
      setFocus(nextFocus);

      void updateUiStateForProject(
        selectedProjectId,
        { blend_ratio: nextFocus }
      );
    },
    [selectedProjectId]
  );

  const handleAutoAssignChange = useCallback(() => {
    setAutoAssign((previous) => {
      const next = !previous;

      void updateUiStateForProject(
        selectedProjectId,
        { auto_assign: next }
      );

      return next;
    });
  }, [selectedProjectId]);

  const handleAssetInjectToggle = useCallback(
    (assetId, name) => {
      setInjectedAssets((previous) => {
        const exists = previous.some(
          (asset) => asset.id === assetId
        );

        if (exists) {
          return previous.filter(
            (asset) => asset.id !== assetId
          );
        }

        return [
          ...previous,
          {
            id: assetId,
            name,
            pinned: false,
          },
        ];
      });
    },
    []
  );

  const handleAssetPinToggle = useCallback((assetId) => {
    setInjectedAssets((previous) =>
      previous.map((asset) =>
        asset.id === assetId
          ? {
              ...asset,
              pinned: !asset.pinned,
            }
          : asset
      )
    );
  }, []);

  const handleEphemeralAttach = useCallback((file) => {
    if (!file) {
      return;
    }

    setEphemeralFiles((previous) => [
      ...previous,
      {
        id: crypto.randomUUID(),
        file,
        name: file.name,
        type: file.type,
        size: file.size,
      },
    ]);
  }, []);

  const handleMobileSubmit = useCallback(
    (message) => {
      return submit(message, {
        injectedAssets,
        ephemeralFiles,
        assetsById,

        onTurnSent: () => {
          setInjectedAssets((previous) =>
            previous.filter((asset) => asset.pinned)
          );

          setEphemeralFiles([]);
        },
      });
    },
    [
      assetsById,
      ephemeralFiles,
      injectedAssets,
      submit,
    ]
  );

  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden">
      <MobileProjectsThreadsDrawer
        isOpen={contextDrawerOpen}
        onToggle={() => {
          setContextDrawerOpen((open) => !open);
        }}
        projects={projects}
        projectsLoading={projectsLoading}
        projectsError={projectsError}
        activeProject={activeProject}
        onSelectProject={selectProject}
        onClearProject={clearProject}
        threads={threads}
        threadsLoading={threadsLoading}
        threadsError={threadsError}
        activeThread={activeThread}
        onSelectThread={(threadId) => {
          selectThread(threadId);
          setContextDrawerOpen(false);
        }}
        onClearThread={clearThread}
        onManageThreads={() => {
          setContextDrawerOpen(false);
          setThreadManagerOpen(true);
        }}
        onManageProject={() => {
          setContextDrawerOpen(false);
          setProjectControlOpen(true);
        }}
      />
      <section
        ref={messageScrollerRef}
        onScroll={handleScroll}
        className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4"
      >
        {loadingInitialMessages ? (
          <div className="flex h-full items-center justify-center text-sm text-neutral-500">
            Loading conversation…
          </div>
        ) : (
          <div className="min-w-0 space-y-5">
            <div className="text-center text-xs italic text-neutral-600">
              Recent conversation
            </div>

            {visibleMessages.map((message) => (
              <MessageItem
                key={message.message_id}
                audioControls={audioControls}
                presentation="mobile"
                msg={message}
                museName={museName}
                mode="chat"
                connecting={connecting}
                setMessages={setMessages}
                setThreadMessages={NOOP}
                projects={projects}
                projectsLoading={projectsLoading}
                projectMap={projectMap}
                threads={threads}
                multiSelectEnabled={mobileSelectionMode}
                isSelected={selectedMessageIds.includes(
                  message.message_id
                )}
                onToggleSelect={toggleMobileSelectedMessage}
                onLongPress={enterMobileSelectionMode}
                showTtsControls={true}
                showMessageActions={false}
              />
            ))}

            {thinking && (
              <div className="rounded-lg border border-purple-500/20 bg-purple-950/20 px-3 py-2 text-sm italic text-purple-200">
                <LoaderCircle className="mr-2 inline h-4 w-4 animate-spin" />
                {status.at(-1) || `${museName} is thinking…`}
              </div>
            )}

            {connecting && (
              <div className="text-center text-xs text-neutral-600">
                Reconnecting…
              </div>
            )}

          </div>
        )}
      </section>

      <MobileThreadManager
        open={threadManagerOpen}
        onClose={() => {
          setThreadManagerOpen(false);
        }}
        threads={threads}
        threadsLoading={threadsLoading}
        threadsError={threadsError}
        activeThreadId={activeThreadId}
        onOpenThread={selectThread}
        onCreateThread={handleCreateMobileThread}
        onManageThread={openManagedThreadSetup}
      />

      <MobileThreadSetup
        open={threadSetupOpen}
        thread={managedThread}
        setThreads={setThreads}
        onClose={closeThreadSetup}
      />

      <MobileSceneSetup
        open={sceneSetupOpen}
        thread={
          managedThread?.type === "scene"
            ? managedThread
            : null
        }
        setThreads={setThreads}
        onClose={closeSceneSetup}
      />

      <MobileProjectControlPanel
        open={projectControlOpen}
        onClose={() => {
          setProjectControlOpen(false);
        }}
        projects={projects}
        selectedProjectId={selectedProjectId}
        activeProject={activeProject}
        onSelectProject={selectProject}
        focus={focus}
        onFocusChange={handleFocusChange}
        autoAssign={autoAssign}
        onAutoAssignChange={handleAutoAssignChange}
        assetsByProjectId={assetsByProjectId}
        assetsLoading={assetsLoading}
        onRefreshAssets={fetchAssets}
        injectedAssets={injectedAssets}
        onToggleAssetInjection={handleAssetInjectToggle}
        onToggleAssetPin={handleAssetPinToggle}
      />

      {mobileSelectionMode && bulkActionsOpen && (
        <MobileBulkActionDrawer
          selectedCount={selectedCount}
          selectedMessages={selectedMessages}
          projects={projects}
          threads={threads}
          actionBusy={bulkActionPending}
          actionError={bulkActionError}
          onApplyAction={handleMobileBulkAction}
          onCreateThreadAndAssign={
            handleMobileCreateThreadAndAssign
          }
        />
      )}

      {mobileSelectionMode ? (
        <MobileBulkActionBar
          selectedCount={selectedCount}
          actionsOpen={bulkActionsOpen}
          disabled={thinking || connecting}
          onToggleActions={() => {
            setBulkActionsOpen((open) => !open);
          }}
          onCancel={cancelMobileSelectionMode}
        />
      ) : (
        <MobileComposer
          museName={museName}
          onSubmit={handleMobileSubmit}
          disabled={thinking}
          ephemeralFiles={ephemeralFiles}
          injectedAssets={injectedAssets}
          assetsById={assetsById}
          onAttachFile={handleEphemeralAttach}
          onRemoveEphemeral={(fileId) => {
            setEphemeralFiles((previous) =>
              previous.filter((file) => file.id !== fileId)
            );
          }}
          onRemoveInjectedAsset={(assetId) => {
            setInjectedAssets((previous) =>
              previous.filter((asset) =>
                asset.id !== assetId
              )
            );
          }}
          onToggleInjectedAssetPin={handleAssetPinToggle}
        />
      )}
    </main>
  );
}