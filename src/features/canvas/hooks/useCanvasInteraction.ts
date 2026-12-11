import {
  useCallback,
  useMemo,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import type { Node, ReactFlowInstance } from "@xyflow/react";
import { useSearchParams, type NavigateFunction } from "react-router-dom";
import {
  focusComponentsOnCanvas,
  goBackInFocusTrail,
  navigateToComponent,
} from "../focus/focusComponents";
import { useFocusTrailStore } from "../focus/focusTrail.store";
import {
  getCachedCanvasSnapshot,
  type Diagram,
  type DiagramModel,
  type ServiceDefinition,
} from "@/features/diagram";
import type { CanvasProps } from "../canvas.types";
import type { CanvasVisualState } from "./useCanvasVisualState";
import { useCanvasDiagramNavigation } from "./useCanvasDiagramNavigation";
import { useCanvasDrillHandlers } from "./useCanvasDrillHandlers";
import { useCanvasEventHandlers } from "./useCanvasEventHandlers";
import { useCanvasKeyboard } from "./useCanvasKeyboard";
import { createKindShortcuts } from "./keyboard/createKindShortcuts";
import { useCanvasSelectionStore } from "./useCanvasSelectionStore";
import { useDiagramStore } from "@/features/diagram/store/diagram.store";
import { useCanvasEffects } from "./useCanvasEffects";
import { useNodeDragParenting } from "./useNodeDragParenting";
import { useCatalogUiStore } from "../catalog/catalogUi.store";
import { useCanvasModeExits } from "./useCanvasModeExits";
import { useFocusTitleRequest } from "./useFocusTitleRequest";
import { useForceSaveToFolder } from "./useForceSaveToFolder";
import { useInsertToolByKey } from "./useInsertToolByKey";
import { useSelectInsertedNodes } from "./useSelectInsertedNodes";

type FlowSlice = ReturnType<typeof import("./useCanvasFlowState").useCanvasFlowState>;
type CompareSlice = ReturnType<typeof import("./useCanvasCompareState").useCanvasCompareState>;
type DiagramActions = ReturnType<typeof import("@/features/diagram").useDiagramActions>;

export interface UseCanvasInteractionParams {
  canvasProps: CanvasProps;
  navigate: NavigateFunction;
  reactFlowInstance: ReactFlowInstance;
  reactFlowWrapperRef: React.RefObject<HTMLDivElement | null>;
  visualState: CanvasVisualState;
  diagram: Diagram | DiagramModel | null | undefined;
  allDiagrams: Record<string, Diagram>;
  actions: DiagramActions;
  services: Record<string, ServiceDefinition>;
  compareState: CompareSlice;
  flowState: FlowSlice;
  showVersions: boolean;
  setShowVersions: Dispatch<SetStateAction<boolean>>;
  setFocusTitleTrigger: Dispatch<SetStateAction<number>>;
  onAutoLayout: () => void;
}

export interface UseCanvasInteractionResult {
  handleDrillDown: (elementId: string) => void;
  handlePanelCollapseToggle: (panelId: string) => void;
  navigateToDiagram: (diagramId: string, nodeId?: string) => void;
  localNodesRef: MutableRefObject<Node[]>;
  innerOnNodesChange: ReturnType<typeof useNodeDragParenting>["onNodesChange"];
  dragTargetPanelId: string | null;
  unparentCandidatePanelId: string | null;
  onNodeDragStop: ReturnType<typeof useNodeDragParenting>["onNodeDragStop"];
  eventHandlers: ReturnType<typeof useCanvasEventHandlers>;
  isPanelOpen: boolean;
  showSearch: boolean;
  setShowSearch: (value: boolean) => void;
  showDiagramSidebar: boolean;
  setShowDiagramSidebar: Dispatch<SetStateAction<boolean>>;
  showCommandPalette: boolean;
  setShowCommandPalette: (value: boolean) => void;
  handleSelectDiagram: (id: string) => void;
  handleSearchSelect: (componentId: string) => void;
  /** A "go to" from the inspector: like a search pick, but remembered on the focus trail. */
  handleNavigateTo: (componentId: string) => void;
  /** Goes back along the focus trail. */
  handleFocusBack: () => void;
}

export function useCanvasInteraction(
  params: UseCanvasInteractionParams,
): UseCanvasInteractionResult {
  const {
    canvasProps,
    navigate,
    reactFlowInstance,
    reactFlowWrapperRef,
    visualState,
    diagram,
    allDiagrams,
    actions,
    services,
    compareState,
    flowState,
    showVersions,
    setShowVersions,
    setFocusTitleTrigger,
    onAutoLayout,
  } = params;

  const [searchParams] = useSearchParams();
  const skipInitialFit = !!searchParams.get("serviceId");
  const { exitFlowPlayback, exitCompareMode } = useCanvasModeExits({
    isPlaying: flowState.isPlaying,
    isCompareMode: compareState.isCompareMode,
    setCompareVersion: actions.setCompareVersion,
  });
  const forceSaveToFolder = useForceSaveToFolder();

  const diagramNavLocked =
    flowState.isRecording || flowState.isPlaying || compareState.isCompareMode;

  const {
    showSearch,
    setShowSearch,
    showDiagramSidebar,
    setShowDiagramSidebar,
    showCommandPalette,
    setShowCommandPalette,
    handleSelectDiagram,
  } = useCanvasDiagramNavigation({
    diagram,
    allDiagrams,
    diagramNavLocked,
    clearCanvasSelection: visualState.clearCanvasSelection,
    actions,
    onOpenDiagram: canvasProps.onOpenDiagram,
    diagramSidebarOpen: canvasProps.diagramSidebarOpen,
    onDiagramSidebarOpenChange: canvasProps.onDiagramSidebarOpenChange,
    navigate,
    setShowVersions,
  });

  const navigateToDiagram = useCallback(
    (diagramId: string, nodeId?: string) => {
      actions.openDiagram(diagramId);
      navigate(`/model/${diagramId}${nodeId ? `?nodeId=${nodeId}` : ""}`);
    },
    [actions, navigate],
  );

  const { handleDrillDown, handlePanelCollapseToggle } = useCanvasDrillHandlers({
    diagram,
    allDiagrams,
    diagramNavLocked,
    clearCanvasSelection: visualState.clearCanvasSelection,
    updateComponent: actions.updateComponent,
    openDiagram: actions.openDiagram,
    navigate,
    onOpenDiagram: canvasProps.onOpenDiagram,
    onDrillDownToDiagram: canvasProps.onDrillDownToDiagram,
  });

  const localNodesRef = useRef<Node[]>([]);
  const {
    dragTargetPanelId,
    unparentCandidatePanelId,
    onNodesChange: innerOnNodesChange,
    onNodeDragStop,
  } = useNodeDragParenting({
    diagram,
    nodes: localNodesRef.current,
    updateNodeLayout: actions.updateNodeLayout,
    batchUpdateNodeLayouts: actions.batchUpdateNodeLayouts,
    batchCommitNodeDrag: actions.batchCommitNodeDrag,
    addSharedRef: actions.addSharedRef,
  });

  const handleRequestFocusTitle = useFocusTitleRequest(
    visualState.selectedNodeId,
    visualState.selectedEdgeId,
    setFocusTitleTrigger,
  );

  /**
   * Wrapped once: an inline arrow here re-creates `onConnectEnd`, which React
   * Flow tracks, so every Canvas render became a store notification for all
   * subscribers. `useReactFlow()` is memoised on `viewportInitialized`, so the
   * instance is stable once the pane is up.
   */
  const screenToFlowPosition = useCallback(
    (pos: { x: number; y: number }) => reactFlowInstance.screenToFlowPosition(pos),
    [reactFlowInstance],
  );

  const eventHandlers = useCanvasEventHandlers({
    visualState,
    isPlaying: flowState.isPlaying,
    isCompareMode: compareState.isCompareMode,
    isFlowPanelOpen: !!canvasProps.isFlowPanelOpen,
    onYieldFlowPanel: canvasProps.onYieldFlowPanel,
    updateViewport: actions.updateViewport,
    addConnection: actions.addConnection,
    screenToFlowPosition,
    onRequestFocusTitle: handleRequestFocusTitle,
  });

  const isPanelOpen =
    !!(visualState.selectedNodeId || visualState.selectedEdgeId) &&
    !flowState.isRecording &&
    !compareState.isCompareMode &&
    visualState.noteInlineEditingId === null &&
    visualState.jsonViewerInlineEditingId === null;

  const { selectInsertedNode } = useSelectInsertedNodes(visualState);
  const insertToolByKey = useInsertToolByKey(reactFlowWrapperRef, isPanelOpen, selectInsertedNode);

  const handleSearchSelect = useCallback(
    (componentId: string) => {
      setShowSearch(false);
      useFocusTrailStore.getState().clear();
      focusComponentsOnCanvas(reactFlowInstance, visualState, [componentId]);
    },
    [reactFlowInstance, setShowSearch, visualState],
  );

  const handleNavigateTo = useCallback(
    (componentId: string) => {
      const nameOf = (id: string) =>
        (diagram ? getCachedCanvasSnapshot(diagram).components[id]?.name : undefined) ??
        diagram?.snapshot.connections[id]?.label ??
        id;
      navigateToComponent(reactFlowInstance, visualState, componentId, nameOf);
    },
    [diagram, reactFlowInstance, visualState],
  );

  const handleFocusBack = useCallback(() => {
    goBackInFocusTrail(reactFlowInstance, visualState);
  }, [reactFlowInstance, visualState]);

  // One instance for the canvas's life: it remembers that a gesture just
  // opened a name field, across the re-renders that gesture causes.
  const requestFocusTitleRef = useRef(handleRequestFocusTitle);
  requestFocusTitleRef.current = handleRequestFocusTitle;
  const kindShortcuts = useMemo(
    () =>
      createKindShortcuts({
        getDiagram: () => {
          const state = useDiagramStore.getState();
          return state.activeDiagramId ? state.diagrams[state.activeDiagramId] : null;
        },
        getSelectedIds: () => {
          const { selectedNodeIds, selectedEdgeId } = useCanvasSelectionStore.getState();
          if (selectedNodeIds.size > 0) return [...selectedNodeIds];
          return selectedEdgeId ? [selectedEdgeId] : [];
        },
        select: (id) => {
          const selection = useCanvasSelectionStore.getState();
          selection.setSelectedEdgeId(null);
          selection.setSelectedNodeIds(new Set([id]));
          selection.setSelectedNodeId(id);
        },
        selectConnection: (id) => {
          const selection = useCanvasSelectionStore.getState();
          selection.setSelectedNodeIds(new Set());
          selection.setSelectedNodeId(null);
          selection.setSelectedEdgeId(id);
        },
        requestEditLabel: (id) => requestFocusTitleRef.current(id),
      }),
    [],
  );

  useCanvasKeyboard({
    kindHandler: kindShortcuts.handler,
    kindLabelFieldHandler: kindShortcuts.fromLabelField,
    diagram,
    setCompareVersion: actions.setCompareVersion,
    isCompareMode: compareState.isCompareMode,
    services,
    selectedNodeId: visualState.selectedNodeId,
    selectedEdgeId: visualState.selectedEdgeId,
    reactFlowInstance,
    reactFlowWrapperRef,
    setSelectedNodeId: visualState.setSelectedNodeId,
    setSelectedNodeIds: visualState.setSelectedNodeIds,
    setSelectedEdgeId: visualState.setSelectedEdgeId,
    setContextMenu: () => visualState.setContextMenu(null),
    undo: actions.undo,
    redo: actions.redo,
    removeElements: actions.removeElements,
    groupNodes: actions.groupNodes,
    ungroupNodes: actions.ungroupNodes,
    setParent: actions.setParent,
    updateNodeLayout: actions.updateNodeLayout,
    copyToClipboard: actions.copyToClipboard,
    pasteFromClipboard: actions.pasteFromClipboard,
    importDrawioResult: actions.importDrawioResult,
    hydrateClipboard: actions.hydrateClipboard,
    clearClipboard: actions.clearClipboard,
    clearHighlight: visualState.clearHighlight,
    addComponent: actions.addComponent,
    isPanelOpen,
    isFlowPanelOpen: !!canvasProps.isFlowPanelOpen,
    isPlaying: flowState.isPlaying,
    isRecording: flowState.isRecording,
    isSearchOpen: showSearch,
    onOpenSearch: () => {
      setShowCommandPalette(false);
      setShowSearch(true);
    },
    isVersionsDrawerOpen: showVersions,
    onCloseVersionsDrawer: () => setShowVersions(false),
    isCommandPaletteOpen: showCommandPalette,
    onToggleDiagramSidebar: () => {
      if (diagramNavLocked) return;
      setShowDiagramSidebar((value) => !value);
    },
    onOpenCommandPalette: () => {
      if (diagramNavLocked) return;
      setShowSearch(false);
      setShowCommandPalette(true);
    },
    onOpenCatalog: () => {
      if (diagramNavLocked || !!canvasProps.isFlowPanelOpen) return;
      visualState.setQuickInsert(null);
      useCatalogUiStore.getState().setOpen(true);
    },
    onInsertTool: insertToolByKey,
    onOpenQuickInsert: ({ screenPos, flowPos }) => {
      if (diagramNavLocked || !!canvasProps.isFlowPanelOpen) return;
      visualState.setQuickInsert({ screenPos, flowPos });
    },
    onAutoLayout,
    forceSaveToFolder,
    resetEdgeControlPoints: actions.resetEdgeControlPoints,
    updateComponent: actions.updateComponent,
    cancelInFlightGesture: eventHandlers.cancelInFlightGesture,
    onExitFlowPlayback: exitFlowPlayback,
    onExitCompareMode: exitCompareMode,
  });

  useCanvasEffects({
    diagram,
    reactFlowInstance,
    isPlaying: flowState.isPlaying,
    activeFlow: flowState.activeFlow,
    currentStepId: flowState.currentStepId,
    onClearSelection: visualState.clearCanvasSelection,
    skipInitialFit,
  });

  return {
    handleDrillDown,
    handlePanelCollapseToggle,
    navigateToDiagram,
    localNodesRef,
    innerOnNodesChange,
    dragTargetPanelId,
    unparentCandidatePanelId,
    onNodeDragStop,
    eventHandlers,
    isPanelOpen,
    showSearch,
    setShowSearch,
    showDiagramSidebar,
    setShowDiagramSidebar,
    showCommandPalette,
    setShowCommandPalette,
    handleSelectDiagram,
    handleSearchSelect,
    handleNavigateTo,
    handleFocusBack,
  };
}
