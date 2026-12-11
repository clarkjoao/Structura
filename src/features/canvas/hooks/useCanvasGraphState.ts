import { useCallback, useMemo, type MutableRefObject } from "react";
import type { TFunction } from "i18next";
import { useStoreApi, type Node } from "@xyflow/react";
import type { Component } from "@/features/diagram";
import type { DiagramVersionState } from "../nodes/useCanvasNodes";
import type { Flow } from "@/features/diagram";
import { useDiagramStore, versionChanges as readVersionChanges } from "@/features/diagram";
import { useCanvasEdges } from "../edges/useCanvasEdges";
import { useCanvasConnectionDerivations } from "../edges/useCanvasConnectionDerivations";
import { useCanvasHandleReorder } from "../edges/useCanvasHandleReorder";
import { useCanvasNodes } from "../nodes/useCanvasNodes";
import { resolveNodeDescriptor } from "../nodes/node-types";
import { EMPTY_VIEW_SNAPSHOT, resolveViewSnapshot } from "../core/resolveViewSnapshot";
import { remapConnectionsToVisible } from "../core/compactView";
import { hideSharedEdges } from "@/features/diagram/utils/shared";
import { useSharedRevealStore } from "../shared/useSharedRevealStore";
import { useTextToolStore } from "../text/textLayer.store";
import { useConnectionInternalsSync } from "./useConnectionInternalsSync";
import { useLocalNodes } from "./useLocalNodes";
import { useSyncSelectionControls } from "../selection/selectionControls";
import { useFlowMode } from "../flow/FlowModeContext";
import { useCanvasPreferencesStore } from "../preferences";
import { versionGhostView } from "../core/versionGhosts";

type FlowSlice = ReturnType<typeof import("./useCanvasFlowState").useCanvasFlowState>;
type CompareSlice = ReturnType<typeof import("./useCanvasCompareState").useCanvasCompareState>;
type DiagramActions = ReturnType<typeof import("@/features/diagram").useDiagramActions>;
type ResolvedSnapshot = import("@/features/diagram").ResolvedSnapshot;
type NodeDragParenting = ReturnType<typeof import("./useNodeDragParenting").useNodeDragParenting>;
type IsNodeHiddenByTagFilter = (c: Component) => boolean;

export interface UseCanvasGraphStateParams {
  diagram:
    | import("@/features/diagram").Diagram
    | import("@/features/diagram").DiagramModel
    | null
    | undefined;
  resolved: ResolvedSnapshot | null;
  diagramVersionState: DiagramVersionState | null;
  flows: Flow[];
  // Selection/highlight values that previously formed nodeSelectionState — passed directly
  // so useCanvasController can drop its useMemo wrappers.
  selectedNodeId: string | null;
  selectedNodeIds: Set<string>;
  highlightedNodeIds: Set<string>;
  dragTargetPanelId: string | null;
  unparentCandidatePanelId: string | null;
  isNodeHiddenByTagFilter: IsNodeHiddenByTagFilter;
  // Selection callbacks passed directly.
  setSelectedEdgeId: (id: string | null) => void;
  setSelectedNodeIds: (ids: Set<string> | ((prev: Set<string>) => Set<string>)) => void;
  setSelectedNodeId: (id: string | null) => void;
  selectedEdgeIds: ReadonlySet<string>;
  visibleTags: Set<string> | null;
  setNoteInlineEditingId: (id: string | null) => void;
  setJsonViewerInlineEditingId: (id: string | null) => void;
  localNodesRef: MutableRefObject<Node[]>;
  innerOnNodesChange: NodeDragParenting["onNodesChange"];
  visibleComponents: Component[];
  visibleConnections: import("@/features/diagram").Connection[];
  services: Record<string, import("@/features/diagram").ServiceDefinition>;
  allDiagrams: Record<string, import("@/features/diagram").Diagram>;
  // Direct slices instead of wrapped contexts.
  compareState: CompareSlice;
  flowState: FlowSlice;
  isViewingCoverage: boolean;
  onPlayFlow?: (flowId: string) => void;
  handleDrillDown: (elementId: string) => void;
  handlePanelCollapseToggle: (panelId: string) => void;
  navigateToDiagram?: (diagramId: string, nodeId?: string) => void;
  actions: DiagramActions;
  updateNodeInternals: (nodeIds: string[]) => void;
  t: TFunction;
}

export function useCanvasGraphState(params: UseCanvasGraphStateParams) {
  const {
    diagram,
    resolved,
    diagramVersionState,
    flows,
    selectedEdgeIds,
    visibleTags,
    setNoteInlineEditingId,
    setJsonViewerInlineEditingId,
    localNodesRef,
    innerOnNodesChange,
    visibleComponents,
    visibleConnections,
    services,
    allDiagrams,
    compareState,
    flowState,
    isViewingCoverage,
    onPlayFlow,
    handleDrillDown,
    handlePanelCollapseToggle,
    navigateToDiagram,
    actions,
    updateNodeInternals,
    t,
  } = params;

  // Build nodeSelectionState and selectionCallbacks from direct params — avoids extra
  // useMemo wrappers in useCanvasController.
  const nodeSelectionState = {
    selectedNodeId: params.selectedNodeId,
    selectedNodeIds: params.selectedNodeIds,
    highlightedNodeIds: params.highlightedNodeIds,
    dragTargetPanelId: params.dragTargetPanelId,
    unparentCandidatePanelId: params.unparentCandidatePanelId,
    isNodeHiddenByTagFilter: params.isNodeHiddenByTagFilter,
  };

  const {
    selectedNodeId,
    selectedNodeIds,
    highlightedNodeIds,
    dragTargetPanelId,
    unparentCandidatePanelId,
    isNodeHiddenByTagFilter,
  } = nodeSelectionState;

  const effectiveFlowHighlight = flowState.flowHighlight;
  // "Show the N edges" of a shared element: a view state, never saved.
  const revealedOriginals = useSharedRevealStore((state) => state.originals);
  const textsVisible = useTextToolStore((state) => state.layerVisible);
  // …and the edge a flow step is on, while it is being read (F5): hidden by a
  // shared element, it is drawn for that step and hidden again after.
  const activeConnId = effectiveFlowHighlight.activeConnId;
  const sharedReveal = useMemo(
    () => ({
      originals: revealedOriginals,
      ...(activeConnId ? { connections: new Set([activeConnId]) } : {}),
    }),
    [revealedOriginals, activeConnId],
  );

  /*
   * What the canvas shows — the rule the viewer uses too. Keyed on exactly
   * the resolved-snapshot references the store selectors already hand out
   * (`getCachedCanvasSnapshot`), so it is rebuilt when components, layouts or
   * connections change and never on an unrelated store write.
   */
  const resolvedComponentsRef = resolved?.components;
  const resolvedNodeLayoutsRef = resolved?.nodeLayouts;
  const resolvedConnectionsRef = resolved?.connections;
  const view = useMemo(
    () =>
      diagram
        ? resolveViewSnapshot(
            diagram,
            {
              versionId: diagram.activeVersionId ?? null,
              compareVersionId: diagram.compareVersionId ?? null,
              reveal: sharedReveal,
              textsVisible,
            },
            resolveNodeDescriptor,
          )
        : EMPTY_VIEW_SNAPSHOT,
    // `diagram` is read for its scene ids and cache key only; the snapshot
    // references below are what the view depends on.
    // See the note above: `diagram` is the cache key, the snapshot refs are the real inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      diagram?.id,
      diagram?.activeVersionId,
      diagram?.compareVersionId,
      // The text layer is the editor's own state, not part of the resolved snapshot.
      textsVisible,
      // The legend is a flag of the diagram itself, not part of the resolved snapshot.
      diagram?.showLegend,
      diagram?.legendOverrides,
      resolvedComponentsRef,
      resolvedNodeLayoutsRef,
      resolvedConnectionsRef,
      sharedReveal,
    ],
  );

  /*
   * The changes view: with a Version active (and no comparison), what it changes against the
   * base — outlines for added and changed, ghosts for what it removes. Drawn only, never stored.
   */
  const showVersionChanges = useCanvasPreferencesStore((state) => state.showVersionChanges);
  const changesVersionId =
    showVersionChanges && !compareState.isCompareMode ? (diagram?.activeVersionId ?? null) : null;
  const versionChanges = useMemo(
    () => (diagram && changesVersionId ? readVersionChanges(diagram, changesVersionId) : null),
    // The Version object and the base snapshot are what the changes depend on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [changesVersionId, diagram?.versions, diagram?.snapshot],
  );
  const ghostView = useMemo(
    () =>
      diagram && versionChanges
        ? versionGhostView(
            diagram,
            versionChanges,
            new Set(Object.keys(resolvedComponentsRef ?? {})),
            resolveNodeDescriptor,
            textsVisible,
          )
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [versionChanges, resolvedComponentsRef, diagram?.nodeLayouts, textsVisible],
  );

  // Edges into a compact container's children are drawn on the container —
  // the same remap the view applies for the reader (`remapConnectionsToVisible`).
  const drawnConnections = useMemo(
    () =>
      remapConnectionsToVisible(
        hideSharedEdges(visibleConnections, resolved?.components ?? {}, sharedReveal),
        resolved?.components ?? {},
        view.compactContainerIds,
        view.compactTabIds,
      ),
    [
      visibleConnections,
      resolved?.components,
      view.compactContainerIds,
      view.compactTabIds,
      sharedReveal,
    ],
  );

  const { panelIds, connectionCountPerNode, edgeHandleAssignments, effectiveHandleOrder } =
    useCanvasConnectionDerivations({
      visibleComponents,
      visibleConnections: drawnConnections,
      resolvedComponents: resolved?.components ?? {},
    });

  const handleAddEndpointToGroup = useCallback(
    (groupId: string) => {
      actions.addComponent("endpoint", t("canvas.newEndpoint"), groupId);
    },
    [actions, t],
  );

  const { onReorderHandle } = useCanvasHandleReorder({
    effectiveHandleOrder,
    updateHandleOrder: actions.updateHandleOrder,
  });

  const storeNodes = useCanvasNodes({
    diagram,
    diagramVersionState,
    flows,
    resolvedComponents: resolved?.components ?? {},
    resolvedNodeLayouts: resolved?.nodeLayouts ?? {},
    versionBadgeByComponentId: compareState.versionBadgeByComponentId,
    compareVisualByComponentId: compareState.compareVisualByComponentId,
    isCompareMode: compareState.isCompareMode,
    view,
    panelIds,
    selectedNodeId,
    selectedNodeIds,
    highlightedNodeIds,
    services,
    allDiagrams,
    handleDrillDown,
    handlePanelCollapseToggle,
    navigateToDiagram,
    isPlaying: flowState.isPlayingEffective,
    dragTargetPanelId,
    unparentCandidatePanelId,
    connectionCountPerNode,
    effectiveHandleOrder,
    onReorderHandle,
    flowHighlight: effectiveFlowHighlight,
    activeStep: flowState.activeStep,
    flowBadges: flowState.flowBadges,
    coverage: flowState.coverage,
    isViewingCoverage,
    onPlayFlow,
    onAddEndpointToGroup: handleAddEndpointToGroup,
    isNodeHiddenByTagFilter,
    setNoteInlineEditingId,
    setJsonViewerInlineEditingId,
    updateComponent: actions.updateComponent,
    versionChanges,
    ghostView,
  });

  const lastUndoRedoAt = useDiagramStore((s) => s._lastUndoRedoAt);
  const lastLayoutWriteAt = useDiagramStore((s) => s._lastLayoutWriteAt);

  // `params` is a fresh object literal on every Canvas render, so depending on it
  // rebuilt this callback — and with it `onNodesChange`, which React Flow writes
  // into its store, notifying every node. The three setters it actually uses are
  // stable, so name them instead.
  const { setSelectedEdgeId, setSelectedNodeIds, setSelectedNodeId } = params;
  const onSelectionFromChanges = useCallback(
    (selectedIds: string[]) => {
      // An empty list is a real deselection and must reach the store. It also arrives when React
      // Flow deselects nodes because an edge was clicked, so only reset the edge/menu state when
      // nodes actually got selected.
      if (selectedIds.length > 0) {
        setSelectedEdgeId(null);
      }
      setSelectedNodeIds((prev) => {
        if (prev.size === selectedIds.length && selectedIds.every((id) => prev.has(id))) {
          return prev;
        }
        return new Set(selectedIds);
      });
      setSelectedNodeId(selectedIds[0] ?? null);
    },
    [setSelectedEdgeId, setSelectedNodeIds, setSelectedNodeId],
  );
  const visibleTagsKey = useMemo(
    () => (visibleTags ? [...visibleTags].sort().join("\x00") : null),
    [visibleTags],
  );

  /*
   * A drag frame's only reader is React Flow, and `<ReactFlow nodes>` reaches
   * its store through `setNodes`. Calling it here is that same call without a
   * Canvas render: the controller's hook chain runs on store changes, not once
   * per pointermove. The `nodes` prop catches up on the first render after the
   * gesture -- the drag's last change carries `dragging: false`.
   */
  const reactFlowStore = useStoreApi();

  // What the selection disables on each node, read by the nodes' own controls
  // (see `selectionControls.ts`); the card data no longer carries it.
  const { isRecording } = useFlowMode();
  useSyncSelectionControls(selectedNodeIds, !flowState.isPlayingEffective && !isRecording);
  const publishDragFrame = useCallback(
    (dragged: Node[]) => {
      reactFlowStore.getState().setNodes(dragged);
    },
    [reactFlowStore],
  );

  // Ghosts are drawn only: React Flow measures them, but nothing of theirs reaches the store.
  const ghostIds = useMemo(
    () => new Set(ghostView?.nodes.map((n) => n.component.id) ?? []),
    [ghostView],
  );
  const onLiveNodesChange = useCallback<typeof innerOnNodesChange>(
    (changes) => {
      const live =
        ghostIds.size === 0
          ? changes
          : changes.filter((change) => !("id" in change) || !ghostIds.has(change.id));
      if (live.length > 0) innerOnNodesChange(live);
    },
    [ghostIds, innerOnNodesChange],
  );

  const { nodes, onNodesChange } = useLocalNodes(
    storeNodes,
    onLiveNodesChange,
    localNodesRef,
    onSelectionFromChanges,
    diagram,
    publishDragFrame,
    lastUndoRedoAt,
    lastLayoutWriteAt,
  );

  const edges = useCanvasEdges({
    diagram,
    view,
    edgeHandleAssignments,
    selectedEdgeIds,
    isPlaying: flowState.isPlayingEffective,
    isCompareMode: compareState.isCompareMode,
    compareConnectionOpacity: compareState.compareConnectionOpacity,
    activeStep: flowState.activeStep,
    flowHighlight: effectiveFlowHighlight,
    flowBadges: flowState.flowBadges,
    coverage: flowState.coverage,
    visibleTags,
    visibleTagsKey,
    versionChanges,
    ghostView,
  });

  useConnectionInternalsSync(connectionCountPerNode, updateNodeInternals);

  return {
    nodes,
    edges,
    onNodesChange,
    effectiveHandleOrder,
    panelIds,
    edgeHandleAssignments,
  };
}
