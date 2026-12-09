"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";

import { useConfig } from "@/hooks/ConfigContext";
import { useMainChatTransport } from "@/hooks/useMainChatTransport";
import { useProjects } from "@/hooks/useProjects";
import { useThreads } from "@/hooks/useThreads";
import { useAudioControls } from "@/hooks/useAudioControls";
import MobileComposer from "@/components/mobile/MobileComposer";
import MobileProjectsThreadsDrawer from "@/components/mobile/MobileProjectsThreadsDrawer";
import MobileThreadManager from "@/components/mobile/MobileThreadManager";
import MobileThreadSetup from "@/components/mobile/MobileThreadSetup";
import MobileSceneSetup from "@/components/mobile/MobileSceneSetup";
import { createThread } from "@/utils/threadActions";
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

  const projectSettings = selectedProjectId
    ? uiStates?.projects?.per_project?.[selectedProjectId] ?? {}
    : {};

  const defaultProjectSettings =
    uiStates?.projects?.default_project_settings ?? {};

  const autoAssign =
    typeof projectSettings.auto_assign === "boolean"
      ? projectSettings.auto_assign
      : typeof defaultProjectSettings.auto_assign === "boolean"
      ? defaultProjectSettings.auto_assign
      : true;

  const blendRatio =
    typeof projectSettings.blend_ratio === "number"
      ? projectSettings.blend_ratio
      : typeof defaultProjectSettings.blend_ratio === "number"
      ? defaultProjectSettings.blend_ratio
      : 0.5;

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
    blendRatio,
  });

  const [atBottom, setAtBottom] = useState(true);
  const [contextDrawerOpen, setContextDrawerOpen] =
    useState(false);
  const [threadManagerOpen, setThreadManagerOpen] =
    useState(false);
  const [threadSetupOpen, setThreadSetupOpen] =
    useState(false);
  const [sceneSetupOpen, setSceneSetupOpen] =
    useState(false);

  const [managedThreadId, setManagedThreadId] =
    useState("");

  const messageScrollerRef = useRef(null);

  const visibleMessages = activeThreadId
    ? threadMessages
    : messages;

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
                multiSelectEnabled={false}
                isSelected={false}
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

      <MobileComposer
        museName={museName}
        onSubmit={submit}
        disabled={thinking}
      />
    </main>
  );
}