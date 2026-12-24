import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowLeft,
  CircleHelp,
  FileDown,
  FileUp,
  Focus,
  FolderTree,
  Route,
  MoreHorizontal,
  Share2,
} from "lucide-react";
import ShortcutsModal from "@/components/ShortcutsModal";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Canvas,
  DiagramFlowProvider,
  FlowPanel,
  FlowRecorderPanel,
  useDiagramFlow,
  type DiagramFlowInstance,
} from "@/features/canvas";
import { EditorFlowReadingRail } from "@/features/canvas/flow/reading/EditorFlowReadingRail";
import { SaveStatusIndicator } from "@/features/canvas/components/SaveStatusIndicator";
import { FileSystemStatus } from "@/components/FileSystemStatus";
import {
  DiagramTitle,
  EmbedModal,
  InspectorRailToggle,
  useFlowMode,
  useInteractionMode,
} from "@/features/canvas";
import { PanelRail, PanelRailButton } from "@/components/PanelRail";
import { PanelRailContext } from "@/components/panelRail.context";
import { openDockedPanel, registerDockedPanelCloser } from "@/components/dockedPanels";
import { useFlowPanelHandover } from "@/features/canvas/flow/useFlowPanelHandover";
import { RecordingStrip } from "@/features/canvas/flow/recorder/RecordingStrip";
import { useFlowReadingKeys } from "@/features/canvas/flow/reading/useFlowReadingKeys";
import { useDiagramStore, useStorageMonitor, type Diagram, type Flow } from "@/features/diagram";
import { setCanvasHooks } from "@/features/agent-bridge/capture";
import { exportPng } from "@/lib/export-service/export-png";
import { StorageWarningBanner } from "@/features/canvas/components/StorageWarningBanner";
import { CollabToolbar, useCollab } from "@/features/collaboration";
import {
  DocumentPaneSlot,
  DocumentPaneToggles,
} from "@/features/plugins/components/DocumentPaneSlot";
import { ExportModal } from "./ExportModal";
import { ShareModal } from "./ShareModal";
import type { WorkspaceContentProps } from "./types";
import { downloadFile, type DiagramExportFormat } from "@/lib/export-service";
import { exportFilenameSlug } from "@/features/diagram/utils";
import { FIT_VIEW_DURATION_MS } from "@/features/canvas/canvas.constants";
import { getViewportCenter } from "@/features/canvas/viewport-utils";

/** Stable identity, so the progress memo is not rebuilt on every render. */
const EMPTY_HISTORY: string[] = [];

function DiagramFlowInstanceBridge({
  onReady,
}: {
  onReady: (instance: DiagramFlowInstance) => void;
}): null {
  const reactFlowInstance = useDiagramFlow();
  useEffect(() => {
    onReady(reactFlowInstance);
  }, [onReady, reactFlowInstance]);
  return null;
}

/**
 * The active diagram while `open`, and the last one seen while closed (so the dialog can animate
 * out). Closed, it does not subscribe to the diagram at all.
 */
function useActiveDiagramWhileOpen(open: boolean): Diagram | null {
  const live = useDiagramStore((state) =>
    open && state.activeDiagramId ? (state.diagrams[state.activeDiagramId] ?? null) : null,
  );
  const last = useRef<Diagram | null>(null);
  if (live) last.current = live;
  return live ?? last.current;
}

interface DiagramDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function ActiveDiagramEmbedModal({ open, onOpenChange }: DiagramDialogProps) {
  const diagram = useActiveDiagramWhileOpen(open);
  if (!diagram) return null;
  return <EmbedModal open={open} onOpenChange={onOpenChange} diagram={diagram} />;
}

function ActiveDiagramShareModal({ open, onOpenChange }: DiagramDialogProps) {
  const diagram = useActiveDiagramWhileOpen(open);
  if (!diagram) return null;
  return <ShareModal open={open} onOpenChange={onOpenChange} diagram={diagram} />;
}

export function WorkspaceContent({
  showFlows,
  setShowFlows,
  isViewingCoverage,
  showShortcuts,
  setShowShortcuts,
  navStack,
  handleOpenDiagram,
  handleDrillDownToDiagram,
  handleDrillUp,
  handleDrillUpTo,
  handleCopyDrawio,
  handleCopyJson,
  handleExportFormats,
  onOpenImport,
  onStartCollab,
  onCollabSessionEnded,
  copiedClipboardKind,
  flows,
  backHref,
  focusMode,
  onToggleFocusMode,
}: WorkspaceContentProps) {
  const { t } = useTranslation();
  const {
    session,
    isReady,
    collabUrl,
    participantCount,
    maxParticipants,
    peerLimitReached,
    closeSession,
    updateSelectedNode,
  } = useCollab();
  // Only what this page draws. The whole diagram changes on every edit — a peer's included — and
  // subscribing to it re-rendered the page, every modal with it, many times a second in a session.
  const diagram = useDiagramStore(
    useShallow((state) => {
      const active = state.activeDiagramId ? state.diagrams[state.activeDiagramId] : undefined;
      if (!active) return null;
      return {
        id: active.id,
        name: active.name,
        level: active.level,
        description: active.description,
        domain: active.domain,
        activeVersionId: active.activeVersionId,
        compareVersionId: active.compareVersionId,
        versions: active.versions,
      };
    }),
  );
  // The diagrams drilled down through to this one, for the breadcrumb.
  const trailNames = useDiagramStore(
    useShallow((state) => navStack.map((id) => state.diagrams[id]?.name ?? "")),
  );
  const trail = useMemo(
    () => navStack.map((id, index) => ({ id, name: trailNames[index] ?? "" })),
    [navStack, trailNames],
  );
  const activeVersion = diagram?.activeVersionId
    ? diagram.versions?.[diagram.activeVersionId]
    : undefined;
  const flowMode = useFlowMode();
  const playbackState = flowMode.mode.kind === "playing" ? flowMode.mode : null;
  const activeFlow = playbackState?.flow ?? null;
  const currentStepId = playbackState?.currentStepId ?? null;
  const recordingState = flowMode.mode.kind === "recording" ? flowMode.mode : null;
  const isEditingFlow = recordingState ? !recordingState.isNewFlow : false;

  const {
    isRecording,
    isPlaying,
    currentStep,
    isCondition,
    canGoBack,
    canGoForward,
    play,
    switchFlow,
    exitPlay,
    goBack,
    goNext,
    goToStep,
    chooseBranch,
    stepOver,
    stepOut,
    callStack,
    stepOverTarget,
    stepOutFrameId,
    togglePinnedKey,
    startRecording,
    cancelRecording,
    finalizeRecording,
    onRecordUndo,
    onRecordCondition,
    editFlow,
    recordingContext,
    setRecordingContext,
  } = flowMode;

  useStorageMonitor();

  // Only one docked panel is open at a time: the flows panel closes when another one opens, and
  // opening it closes the others.
  useEffect(() => registerDockedPanelCloser("flows", () => setShowFlows(false)), [setShowFlows]);
  // The agent bridge's capture belongs to this canvas; it goes when the canvas does.
  useEffect(() => () => setCanvasHooks(null), []);
  useEffect(() => {
    if (showFlows) openDockedPanel("flows");
  }, [showFlows]);

  useEffect(() => {
    if (isPlaying) setShowFlows(false);
  }, [isPlaying, setShowFlows]);

  useEffect(() => {
    if (session) {
      setShowFlows(false);
    }
  }, [session, setShowFlows]);

  useFlowPanelHandover({
    isRecording,
    isCollaborating: Boolean(session),
    setShowFlows,
  });

  useFlowReadingKeys({
    isReading: flowMode.mode.kind === "playing",
    isCondition,
    onGoNext: goNext,
    onGoBack: goBack,
    onExit: exitPlay,
    onStepOver: stepOver,
    onStepOut: stepOut,
  });

  const interaction = useInteractionMode(diagram);
  const canvasInteractionLocked = !interaction.canEditCanvas;
  const compareModeBlocksRecorder = interaction.isCompareMode;
  const flowButtonLocked = canvasInteractionLocked || !interaction.canUseFlow;

  const startRecordingWhenAllowed = useCallback(() => {
    if (!interaction.canUseFlow) {
      toast.warning(t("flows.unavailableDuringCollab"));
      return;
    }
    if (compareModeBlocksRecorder) {
      toast.warning(t("flows.recorderBlockedInCompare"));
      return;
    }
    startRecording();
  }, [interaction.canUseFlow, compareModeBlocksRecorder, startRecording, t]);

  const editFlowWhenAllowed = useCallback(
    (flow: Flow) => {
      if (!interaction.canUseFlow) {
        toast.warning(t("flows.unavailableDuringCollab"));
        return;
      }
      if (compareModeBlocksRecorder) {
        toast.warning(t("flows.recorderBlockedInCompare"));
        return;
      }
      editFlow(flow);
    },
    [interaction.canUseFlow, compareModeBlocksRecorder, editFlow, t],
  );

  const reactFlowInstanceRef = useRef<DiagramFlowInstance | null>(null);
  const flowOptions = useMemo(
    () => flows.map((flow) => ({ id: flow.id, name: flow.name })),
    [flows],
  );
  const handleEndCollab = useCallback(() => {
    closeSession();
    onCollabSessionEnded?.();
  }, [closeSession, onCollabSessionEnded]);
  const [diagramSidebarOpen, setDiagramSidebarOpen] = useState(false);
  const [embedModalOpen, setEmbedModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);

  const handleExportWithInstance = useCallback(
    async (
      formats: DiagramExportFormat[],
      pluginExporterIds: string[],
      framing?: "viewport" | "full",
    ) => {
      return handleExportFormats(
        formats,
        pluginExporterIds,
        reactFlowInstanceRef.current ?? undefined,
        framing,
      );
    },
    [handleExportFormats],
  );

  const flowModeRef = useRef(flowMode.mode);
  flowModeRef.current = flowMode.mode;

  // Plays the flow on the canvas, one capture per step, and downloads the GIF. The reading the
  // user had open is put back afterwards; an idle canvas goes back to idle.
  const handleExportFlowAnimation = useCallback(
    async (flowId: string, onProgress: (done: number, total: number) => void) => {
      const state = useDiagramStore.getState();
      const active = state.activeDiagramId ? state.diagrams[state.activeDiagramId] : undefined;
      const flow = flows.find((candidate) => candidate.id === flowId);
      const instance = reactFlowInstanceRef.current;
      if (!active || !flow || !instance) {
        toast.error(t("export.flowAnimation.canvasNotReady"));
        return false;
      }
      const before = flowModeRef.current;
      if (before.kind === "recording") {
        toast.warning(t("export.flowAnimation.busyRecording"));
        return false;
      }
      // Playing a flow pans and zooms the canvas to follow the steps; the reader's view is theirs.
      const viewport = instance.getViewport();
      if (before.kind === "idle") play(flow);
      else switchFlow(flow);
      try {
        const { exportFlowGif } =
          await import("@/lib/export-service/flow-animation/export-flow-gif");
        const blob = await exportFlowGif(active, flow, instance, goToStep, { onProgress });
        downloadFile(blob, `${exportFilenameSlug(active)}-flow.gif`, "image/gif");
        return true;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("export.flowAnimation.failed"));
        return false;
      } finally {
        if (before.kind === "idle") exitPlay();
        else if (before.kind === "playing") {
          switchFlow(before.flow);
          if (before.currentStepId) goToStep(before.currentStepId);
        }
        if (before.kind === "idle") {
          // The last step's pan is still animating, and the reading frame lands a frame or two
          // after the exit: put the view back once they are done, or they would win.
          await new Promise((resolve) => setTimeout(resolve, FIT_VIEW_DURATION_MS + 100));
          await instance.setViewport(viewport, { duration: 0 });
        }
      }
    },
    [flows, t, play, switchFlow, goToStep, exitPlay],
  );

  // The cursor itself is sent from inside the canvas, in flow coordinates (CollabPresenceLayer).
  const handleCanvasPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!session) return;
      const target = event.target as HTMLElement | null;
      const nodeElement = target?.closest?.(".react-flow__node");
      const edgeElement = target?.closest?.(".react-flow__edge");
      const activeId =
        nodeElement?.getAttribute("data-id") ?? edgeElement?.getAttribute("data-id") ?? null;
      updateSelectedNode(activeId);
    },
    [session, updateSelectedNode],
  );

  const handleCanvasPointerLeave = useCallback(() => {
    if (!session) return;
    updateSelectedNode(null);
  }, [session, updateSelectedNode]);

  return (
    <>
      {!focusMode ? (
        <div className="border-b border-border bg-card shrink-0">
          <div className="container flex h-12 items-center justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-center gap-3 text-sm">
              <button
                type="button"
                disabled={canvasInteractionLocked}
                onClick={() => setDiagramSidebarOpen((open) => !open)}
                className={`shrink-0 rounded-md p-1 text-muted-foreground transition-colors ${
                  canvasInteractionLocked ? "opacity-50" : "hover:bg-muted hover:text-foreground"
                }`}
                title={
                  canvasInteractionLocked
                    ? t("diagramNav.unavailableWhileRecordingOrPlayback")
                    : t("diagramNav.openSidebar")
                }
                aria-expanded={diagramSidebarOpen}
                aria-label={t("diagramNav.openSidebar")}
              >
                <FolderTree className="h-4 w-4" />
              </button>
              <Link
                to={backHref}
                className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              {diagram?.domain && (
                <span
                  title={diagram.domain}
                  className="min-w-0 max-w-[10rem] shrink truncate text-muted-foreground"
                >
                  {diagram.domain}
                </span>
              )}
              {diagram && (
                <DiagramTitle
                  diagram={diagram}
                  onDrillUp={navStack.length > 0 ? handleDrillUp : undefined}
                  trail={trail}
                  onOpenTrail={handleDrillUpTo}
                  version={
                    activeVersion ? { name: activeVersion.name, color: activeVersion.color } : null
                  }
                />
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <SaveStatusIndicator />
              <FileSystemStatus compact hideActions />
              <CollabToolbar
                session={session}
                isReady={isReady}
                collabUrl={collabUrl}
                participantCount={participantCount}
                maxParticipants={maxParticipants}
                peerLimitReached={peerLimitReached}
                onStartCollab={interaction.canStartCollab ? onStartCollab : undefined}
                onEndCollab={handleEndCollab}
              />
              <button
                type="button"
                disabled={canvasInteractionLocked}
                onClick={() => setShareModalOpen(true)}
                data-testid="open-share-modal"
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-all ${
                  canvasInteractionLocked
                    ? "opacity-50 pointer-events-none text-muted-foreground border-transparent"
                    : "text-muted-foreground hover:text-foreground border-transparent hover:border-border"
                }`}
                aria-label={t("share.button")}
              >
                <Share2 className="h-3.5 w-3.5" /> {t("share.button")}
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex items-center justify-center rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground border border-transparent hover:border-border transition-all"
                    aria-label={t("canvasToolbar.moreMenuAria")}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-[10rem]">
                  <DropdownMenuItem
                    disabled={canvasInteractionLocked}
                    className="gap-2 text-xs font-medium cursor-pointer"
                    onClick={onOpenImport}
                    data-testid="open-import-modal"
                  >
                    <FileUp className="h-3.5 w-3.5 shrink-0" size={14} />
                    {t("import.toolbarButton")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={canvasInteractionLocked}
                    className="gap-2 text-xs font-medium cursor-pointer"
                    onClick={() => setExportModalOpen(true)}
                  >
                    <FileDown className="h-3.5 w-3.5 shrink-0" size={14} />
                    {t("export.toolbarButton")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="gap-2 text-xs font-medium cursor-pointer"
                    onClick={onToggleFocusMode}
                  >
                    <Focus className="h-3.5 w-3.5 shrink-0" />
                    {t("canvasToolbar.enterFocusMode")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={canvasInteractionLocked}
                    className="gap-2 text-xs font-medium cursor-pointer"
                    onClick={() => setShowShortcuts(true)}
                  >
                    <CircleHelp className="h-3.5 w-3.5 shrink-0" />
                    {t("flows.shortcuts")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      ) : null}
      <div className="flex flex-1 flex-col overflow-hidden min-h-0">
        <StorageWarningBanner />
        <ShortcutsModal open={showShortcuts} onOpenChange={setShowShortcuts} />
        {diagram ? (
          <>
            <ActiveDiagramEmbedModal open={embedModalOpen} onOpenChange={setEmbedModalOpen} />
            <ExportModal
              open={exportModalOpen}
              onOpenChange={setExportModalOpen}
              hasFlows={flows.length > 0}
              flowOptions={flowOptions}
              onExportFlowAnimation={handleExportFlowAnimation}
              onExport={handleExportWithInstance}
              onCopyDrawio={handleCopyDrawio}
              onCopyJson={handleCopyJson}
              copiedClipboardKind={copiedClipboardKind}
            />
            <ActiveDiagramShareModal open={shareModalOpen} onOpenChange={setShareModalOpen} />
          </>
        ) : null}
        <PanelRailContext.Provider value>
          <div className="flex flex-1 min-h-0 overflow-hidden">
            <DiagramFlowProvider>
              {activeFlow && (
                <EditorFlowReadingRail
                  flow={activeFlow}
                  currentStepId={currentStepId}
                  currentStep={currentStep}
                  history={playbackState?.history ?? EMPTY_HISTORY}
                  seen={playbackState?.seen ?? EMPTY_HISTORY}
                  flows={flows}
                  onSelectFlow={(flowId) => {
                    const target = flows.find((candidate) => candidate.id === flowId);
                    if (target) switchFlow(target);
                  }}
                  isCondition={isCondition}
                  canGoBack={canGoBack}
                  canGoForward={canGoForward}
                  onGoNext={goNext}
                  onGoBack={goBack}
                  onGoToStep={goToStep}
                  onChooseBranch={chooseBranch}
                  onExit={exitPlay}
                  callStack={callStack}
                  canStepOver={stepOverTarget !== null}
                  onStepOver={stepOver}
                  stepOutFrameId={stepOutFrameId}
                  onStepOut={stepOut}
                  pinnedKeys={playbackState?.pinnedKeys ?? EMPTY_HISTORY}
                  onTogglePin={togglePinnedKey}
                />
              )}
              <div
                className="flex min-h-0 min-w-0 flex-1 flex-col relative"
                onPointerMove={handleCanvasPointerMove}
                onPointerLeave={handleCanvasPointerLeave}
              >
                <DiagramFlowInstanceBridge
                  onReady={(instance) => {
                    reactFlowInstanceRef.current = instance;
                    // The agent bridge's view (ADR-0016): fit the diagram into view after a
                    // render, and capture the whole diagram (the export's "full" framing, which
                    // leaves the user's view where it is).
                    setCanvasHooks({
                      fit: () => void instance.fitView({ padding: 0.15 }),
                      capture: () => {
                        const state = useDiagramStore.getState();
                        const active = state.activeDiagramId
                          ? state.diagrams[state.activeDiagramId]
                          : undefined;
                        if (!active) return Promise.reject(new Error("No diagram is open."));
                        return exportPng(active, "full", instance);
                      },
                    });
                  }}
                />
                <Canvas
                  onOpenDiagram={handleOpenDiagram}
                  onDrillDownToDiagram={handleDrillDownToDiagram}
                  isViewingCoverage={isViewingCoverage}
                  isFlowPanelOpen={showFlows}
                  onYieldFlowPanel={() => setShowFlows(false)}
                  diagramSidebarOpen={diagramSidebarOpen}
                  onDiagramSidebarOpenChange={setDiagramSidebarOpen}
                  focusMode={focusMode}
                  onToggleFocusMode={onToggleFocusMode}
                  onPlayFlow={(flowId) => {
                    const targetFlow = flows.find((candidate) => candidate.id === flowId);
                    if (targetFlow) play(targetFlow);
                  }}
                />
                {isRecording && recordingState && (
                  <div className="pointer-events-none absolute inset-x-0 top-3 z-30 flex justify-center px-4">
                    <RecordingStrip
                      flowId={recordingState.flowId}
                      context={recordingContext}
                      isEditing={isEditingFlow}
                      onUndo={onRecordUndo}
                      onFork={onRecordCondition}
                      onBackToTrunk={() => setRecordingContext({ mode: "trunk" })}
                      onFinish={finalizeRecording}
                    />
                  </div>
                )}
              </div>
              <DocumentPaneSlot isEditMode={!canvasInteractionLocked} />
              {/* Docked beside the canvas, in the inspector's column — never over the diagram. */}
              {showFlows && !activeFlow && !isRecording && (
                <FlowPanel
                  onClose={() => setShowFlows(false)}
                  onPlay={play}
                  onStartRecording={startRecordingWhenAllowed}
                  onEditFlow={editFlowWhenAllowed}
                  onGetInsertPosition={() => {
                    const instance = reactFlowInstanceRef.current;
                    if (!instance) return { x: 0, y: 0 };
                    return getViewportCenter(instance, !!showFlows);
                  }}
                  panelActionsLocked={compareModeBlocksRecorder || !interaction.canUseFlow}
                  panelActionsLockedTitle={t("diagramNav.unavailableWhileRecordingOrPlayback")}
                />
              )}
            </DiagramFlowProvider>
            {isRecording && recordingState && (
              <FlowRecorderPanel
                flowId={recordingState.flowId}
                recordingContext={recordingContext}
                setRecordingContext={setRecordingContext}
                onCancel={cancelRecording}
                onFinalize={finalizeRecording}
                isEditing={isEditingFlow}
              />
            )}
            <PanelRail label={t("panelShell.rail")}>
              <InspectorRailToggle
                disabled={canvasInteractionLocked}
                displacedBy={showFlows ? { onReclaim: () => setShowFlows(false) } : undefined}
              />
              <PanelRailButton
                label={t("flows.panelTitle")}
                icon={<Route className="h-4 w-4" />}
                active={showFlows || isRecording}
                disabled={flowButtonLocked}
                onClick={() => setShowFlows(!showFlows)}
              />
              <DocumentPaneToggles />
            </PanelRail>
          </div>
        </PanelRailContext.Provider>
      </div>
    </>
  );
}
