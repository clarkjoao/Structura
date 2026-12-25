import { useDiagramStore } from "@/features/diagram/store/diagram.store";
import { kindMarkersFor } from "@/features/diagram-kinds/markers";
import { interactionOf, resolveKindPolicy } from "@/features/diagram-kinds/policy";
import { useMemo, useRef, type CSSProperties } from "react";
import type { Node } from "@xyflow/react";
import type {
  VersionChanges,
  CompareElementVisual,
  Component,
  ComponentPatch,
  Diagram,
  DiagramModel,
  Flow,
  NodeLayout,
  ServiceDefinition,
} from "@/features/diagram";
import {
  endpointCallersByRoute,
  versionConflicts,
  isAncestorLocked,
  buildChildrenIndex,
  isTextType,
} from "@/features/diagram";
import { resolveNodeDescriptor, type NodeBuildContext } from "./node-types";
import { writePolicy } from "../core/canvasInteractionPolicy";
import { projectNodes } from "../core/projectDiagram";
import { projectLegendNode } from "../core/legendNode";
import type { ViewSnapshot } from "../core/resolveViewSnapshot";
import { useFlowMode } from "../flow/FlowModeContext";
import { useCanvasLockStore } from "../hooks/canvasLock.store";
import { applyEditorNodeOverlays, versionGhostOverlay } from "./nodeOverlays";
import type { FlowHighlight, FlowBadges, CoverageInfo } from "../flow/flowState";
import { getPendingNodeIds, getPendingRemovedNodeIds, useLLMStore } from "@/features/llm";

/** The projection's policy on the editor path; interactivity is React Flow's, per canvas. */
const EDITOR_PROJECTION = writePolicy(true);
import { useStableSetByContent } from "../hooks/useStableSetByContent";

/** Whether two projections of the legend say the same thing in the same place. */
function sameLegendNode(a: Node, b: Node): boolean {
  return (
    a.position.x === b.position.x &&
    a.position.y === b.position.y &&
    JSON.stringify(a.data) === JSON.stringify(b.data)
  );
}

export type DiagramVersionState = {
  id: string;
  activeVersionId: string | null;
  hasActiveVersion: boolean;
};

interface UseCanvasNodesParams {
  diagram: Diagram | DiagramModel | null | undefined;
  diagramVersionState: DiagramVersionState | null;
  flows: Flow[];
  resolvedComponents: Record<string, Component>;
  resolvedNodeLayouts: Record<string, NodeLayout>;
  versionBadgeByComponentId: Record<string, { name: string; color: string }>;
  /** What is shown, in render order — `resolveViewSnapshot` for the diagram's own versions. */
  view: ViewSnapshot;
  panelIds: Set<string>;
  selectedNodeId: string | null;
  selectedNodeIds: Set<string>;
  highlightedNodeIds: Set<string>;
  services: Record<string, ServiceDefinition>;
  allDiagrams: Record<string, Diagram>;
  handleDrillDown: (id: string) => void;
  handlePanelCollapseToggle: (id: string) => void;
  navigateToDiagram?: (diagramId: string, nodeId?: string) => void;
  isPlaying: boolean;
  dragTargetPanelId: string | null;
  unparentCandidatePanelId: string | null;
  connectionCountPerNode: Record<string, { incoming: number; outgoing: number }>;
  effectiveHandleOrder: Record<string, { incoming: string[]; outgoing: string[] }>;
  onReorderHandle?: (
    nodeId: string,
    side: "incoming" | "outgoing",
    connId: string,
    direction: "up" | "down",
  ) => void;
  flowHighlight: FlowHighlight;
  activeStep: import("@/features/diagram").FlowStep | null;
  flowBadges: FlowBadges | null;
  coverage: CoverageInfo | null;
  isViewingCoverage: boolean;
  onPlayFlow?: (flowId: string) => void;
  onAddEndpointToGroup?: (groupId: string) => void;
  isCompareMode?: boolean;
  compareVisualByComponentId?: Record<string, CompareElementVisual>;
  isNodeHiddenByTagFilter: (component: Component) => boolean;
  setNoteInlineEditingId?: (id: string | null) => void;
  setJsonViewerInlineEditingId?: (id: string | null) => void;
  updateComponent: (id: string, patch: ComponentPatch) => void;
  /** The changes view: what the active Version changes, when it is on. */
  versionChanges?: VersionChanges | null;
  /** The changes view: the base elements the active Version removes, drawn as ghosts. */
  ghostView?: ViewSnapshot | null;
}

type DataCtx = Omit<
  NodeBuildContext,
  | "diagram"
  | "isPlaying"
  | "isRecording"
  | "flowHighlight"
  | "activeStep"
  | "flowBadges"
  | "coverage"
  | "handleDrillDown"
  | "navigateToDiagram"
  | "onRecordHandleClick"
  | "onPanelCollapseToggle"
  | "onReorderHandle"
  | "onPlayFlow"
  | "onAddEndpointToGroup"
  | "setNoteInlineEditingId"
  | "setJsonViewerInlineEditingId"
  | "updateComponent"
> & {
  highlightedNodeIds: Set<string>;
  isViewingCoverage: boolean;
  /** Only id+name are needed — avoids full Flow[] as a useMemo dependency. */
  flows: { id: string; name: string }[];
};

const EMPTY_CANVAS_NODE_LIST: Node[] = [];

function isSameBuiltFlowNode(a: Node, b: Node): boolean {
  return (
    a.id === b.id &&
    a.type === b.type &&
    a.position === b.position &&
    a.zIndex === b.zIndex &&
    a.connectable === b.connectable &&
    a.selected === b.selected &&
    a.draggable === b.draggable &&
    a.selectable === b.selectable &&
    a.focusable === b.focusable &&
    a.className === b.className &&
    a.dragHandle === b.dragHandle &&
    a.parentId === b.parentId &&
    a.extent === b.extent &&
    a.hidden === b.hidden &&
    a.style === b.style &&
    a.data === b.data &&
    tagKey(a) === tagKey(b)
  );
}

/** A kind's tag rides on data attributes (`kindTagOverlay`). */
function tagKey(node: Node): string {
  const attrs = node.domAttributes as Record<string, unknown> | undefined;
  return `${String(attrs?.["data-kind-tag"] ?? "")}|${String(attrs?.title ?? "")}`;
}

function shallowEqualIgnoringFunctions(
  a: Record<string, unknown> | undefined,
  b: Record<string, unknown> | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keysA = Object.keys(a);
  if (keysA.length !== Object.keys(b).length) return false;
  for (const key of keysA) {
    if (typeof a[key] === "function" && typeof b[key] === "function") continue;
    if (a[key] !== b[key]) return false;
  }
  return true;
}

function shallowEqualStyle(a: CSSProperties | undefined, b: CSSProperties | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keysA = Object.keys(a) as (keyof CSSProperties)[];
  if (keysA.length !== Object.keys(b).length) return false;
  for (const key of keysA) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

export function useCanvasNodes({
  diagram,
  diagramVersionState,
  flows,
  resolvedComponents,
  resolvedNodeLayouts,
  versionBadgeByComponentId,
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
  isPlaying,
  dragTargetPanelId,
  unparentCandidatePanelId,
  connectionCountPerNode,
  effectiveHandleOrder,
  onReorderHandle,
  flowHighlight,
  activeStep,
  flowBadges,
  coverage,
  isViewingCoverage,
  onPlayFlow,
  onAddEndpointToGroup,
  isCompareMode = false,
  compareVisualByComponentId,
  isNodeHiddenByTagFilter,
  setNoteInlineEditingId,
  setJsonViewerInlineEditingId,
  updateComponent,
  versionChanges = null,
  ghostView = null,
}: UseCanvasNodesParams): Node[] {
  const diagramRef = useRef(diagram);
  diagramRef.current = diagram;
  // The kind's markers, subscribed to on their own: a property-only edit (a step's participants)
  // changes a badge without changing anything else the nodes are built from. Memoised per
  // snapshot, so the selector returns the same object while nothing changed.
  const kindMarkerSets = useDiagramStore((state) =>
    kindMarkersFor(diagram ? (state.diagrams[diagram.id] ?? diagram) : null),
  );

  const { isRecording, onRecordHandleClick } = useFlowMode();
  const isCanvasLocked = useCanvasLockStore((state) => state.locked);
  const pendingPreviews = useLLMStore((state) => state.pendingPreviews);
  const pendingNodeIds = useMemo(() => getPendingNodeIds(pendingPreviews), [pendingPreviews]);
  const pendingRemovedIds = useMemo(
    () => getPendingRemovedNodeIds(pendingPreviews),
    [pendingPreviews],
  );

  // Stabilize Sets by content so they don't cause unnecessary dataCtx re-creation on
  // selection/highlight toggles that only add/remove a single member.
  const stablePanelIds = useStableSetByContent(panelIds);
  const stableSelectedNodeIds = useStableSetByContent(selectedNodeIds);
  const stableHighlightedNodeIds = useStableSetByContent(highlightedNodeIds);

  // Derive only what the descriptors need — avoids flows array identity changing on every render.
  const flowsForDescriptor = useMemo(() => flows.map((f) => ({ id: f.id, name: f.name })), [flows]);

  /** One walk over the scripts for the whole diagram, not one per route node. */
  const endpointCallsByRoute = useMemo(() => endpointCallersByRoute(flows), [flows]);

  const callbacksRef = useRef({
    handleDrillDown,
    navigateToDiagram,
    onRecordHandleClick,
    onPanelCollapseToggle: handlePanelCollapseToggle,
    onReorderHandle,
    onPlayFlow,
    onAddEndpointToGroup,
    setNoteInlineEditingId,
    setJsonViewerInlineEditingId,
    updateComponent,
  });
  callbacksRef.current = {
    handleDrillDown,
    navigateToDiagram,
    onRecordHandleClick,
    onPanelCollapseToggle: handlePanelCollapseToggle,
    onReorderHandle,
    onPlayFlow,
    onAddEndpointToGroup,
    setNoteInlineEditingId,
    setJsonViewerInlineEditingId,
    updateComponent,
  };

  const prevNodeDataRef = useRef<
    Map<
      string,
      {
        data: Record<string, unknown>;
        style: CSSProperties | undefined;
        position: { x: number; y: number };
      }
    >
  >(new Map());

  const prevRfNodesByIdRef = useRef<Map<string, Node>>(new Map());
  const prevNodesArrayRef = useRef<Node[]>(EMPTY_CANVAS_NODE_LIST);
  const prevLegendNodeRef = useRef<Node | null>(null);

  const dataCtx: DataCtx | null = useMemo(() => {
    if (!diagram) return null;
    return {
      flows: flowsForDescriptor,
      endpointCallsByRoute,
      resolvedComponents,
      resolvedNodeLayouts,
      versionBadgeByComponentId,
      compareVisualByComponentId,
      isCompareMode,
      services: services ?? {},
      allDiagrams,
      lookupDiagram: (id: string) => allDiagrams[id],
      selectedNodeId,
      selectedNodeIds: stableSelectedNodeIds,
      dragTargetPanelId,
      unparentCandidatePanelId,
      panelIds: stablePanelIds,
      connectionCounts: connectionCountPerNode,
      effectiveHandleOrder,
      highlightedNodeIds: stableHighlightedNodeIds,
      isViewingCoverage,
      childrenIndex: buildChildrenIndex(resolvedComponents),
    };
  }, [
    diagram,
    resolvedComponents,
    resolvedNodeLayouts,
    versionBadgeByComponentId,
    compareVisualByComponentId,
    isCompareMode,
    services,
    allDiagrams,
    selectedNodeId,
    stableSelectedNodeIds,
    dragTargetPanelId,
    unparentCandidatePanelId,
    stablePanelIds,
    connectionCountPerNode,
    effectiveHandleOrder,
    stableHighlightedNodeIds,
    isViewingCoverage,
    flowsForDescriptor,
    endpointCallsByRoute,
  ]);

  const nodeCtxPlayback = useMemo(
    () => ({
      isPlaying,
      isRecording,
      flowHighlight,
      activeStep,
      flowBadges,
      coverage,
    }),
    [isPlaying, isRecording, flowHighlight, activeStep, flowBadges, coverage],
  );

  return useMemo(() => {
    const diagram = diagramRef.current;
    if (!dataCtx || !diagram) {
      prevRfNodesByIdRef.current.clear();
      prevNodesArrayRef.current = EMPTY_CANVAS_NODE_LIST;
      return EMPTY_CANVAS_NODE_LIST;
    }

    // Copies in the active Version whose base changed since: marked until the user resolves them.
    const activeVersionId = diagramVersionState?.activeVersionId ?? null;
    const conflictIds = new Set(
      activeVersionId ? versionConflicts(diagram, activeVersionId).map((c) => c.id) : [],
    );

    const { highlightedNodeIds: hIds, isViewingCoverage: viewingCov, ...restForCtx } = dataCtx;

    const ctx: NodeBuildContext = {
      diagram,
      ...restForCtx,
      ...callbacksRef.current,
      ...nodeCtxPlayback,
    };

    const compareVisual = dataCtx.compareVisualByComponentId;
    const isCmp = dataCtx.isCompareMode ?? false;
    /**
     * A flow being read is a stage, not a workbench: the diagram is there to be
     * followed, and nothing on it should move, join up or take a selection.
     *
     * The gate has to be here rather than only on `<ReactFlow>`. A node that
     * states `draggable` / `selectable` / `connectable` for itself outranks the
     * canvas-wide `nodesDraggable` / `elementsSelectable` / `nodesConnectable`,
     * so a reading that only turned those off still let a node be dragged into
     * a new position — and saved it.
     */
    // The Controls padlock holds every node the same way.
    const isReading = ctx.isPlaying || isCanvasLocked;
    const flowModeActive = ctx.isPlaying || ctx.isRecording;
    // A kind that places its elements (ADR-0014) takes drag and resize away from every node.
    const kindPlaced = !interactionOf(resolveKindPolicy(diagram)).nodesDraggable;
    const { nodes: kindMarked, tags: kindTags } = kindMarkerSets;

    const visibleIds = new Set(view.nodes.map((viewNode) => viewNode.component.id));
    for (const cachedId of prevNodeDataRef.current.keys()) {
      if (!visibleIds.has(cachedId)) prevNodeDataRef.current.delete(cachedId);
    }
    for (const cachedId of prevRfNodesByIdRef.current.keys()) {
      if (!visibleIds.has(cachedId)) prevRfNodesByIdRef.current.delete(cachedId);
    }

    // The base every surface draws (placement, nesting, z-index, order,
    // visibility, data and size) — the viewer runs the same projection. What
    // follows only the editor has, as overlays that cannot move anything.
    const projected = projectNodes(view, ctx, EDITOR_PROJECTION, resolveNodeDescriptor);

    const selectionIsDecoration =
      dataCtx.selectedNodeIds.size > 0 &&
      [...dataCtx.selectedNodeIds].every((id) => {
        const selectedComponent = dataCtx.resolvedComponents[id];
        return selectedComponent !== undefined && isTextType(selectedComponent.type);
      });

    const nextNodes = projected.map((base, index): Node => {
      const viewNode = view.nodes[index]!;
      const comp = viewNode.component;
      const node = applyEditorNodeOverlays(base, viewNode, {
        selectedNodeIds: dataCtx.selectedNodeIds,
        selectionIsDecoration,
        highlightedNodeIds: hIds,
        flowModeActive,
        isViewingCoverage: viewingCov,
        coverage: nodeCtxPlayback.coverage,
        isCompareMode: isCmp,
        compareVisual: compareVisual?.[comp.id],
        hiddenByTag: isNodeHiddenByTagFilter(comp),
        isReading,
        locked: comp.locked === true || isAncestorLocked(comp, dataCtx.resolvedComponents),
        kindPlaced,
        kindMarked: kindMarked.has(comp.id),
        kindTag: kindTags.get(comp.id),
        versionConflict: conflictIds.has(comp.id),
        ...(versionChanges?.added.components.has(comp.id)
          ? { versionChange: "added" as const }
          : versionChanges?.changed.has(comp.id)
            ? { versionChange: "changed" as const }
            : {}),
        pending: pendingRemovedIds.has(comp.id) ? "remove" : pendingNodeIds.has(comp.id),
      });

      // Identity cache, unchanged: React Flow keeps the previous object unless
      // what it draws actually moved.
      const newData = node.data as Record<string, unknown>;
      const newStyle = node.style as CSSProperties;
      const newPosX = node.position.x;
      const newPosY = node.position.y;
      const cached = prevNodeDataRef.current.get(comp.id);
      const stableData =
        cached && shallowEqualIgnoringFunctions(cached.data, newData) ? cached.data : newData;
      const stableStyle =
        cached && shallowEqualStyle(cached.style, newStyle) ? cached.style : newStyle;
      const stablePosition =
        cached && cached.position.x === newPosX && cached.position.y === newPosY
          ? cached.position
          : { x: newPosX, y: newPosY };
      prevNodeDataRef.current.set(comp.id, {
        data: stableData,
        style: stableStyle,
        position: stablePosition,
      });

      const built: Node = {
        ...node,
        position: stablePosition,
        style: stableStyle,
        data: stableData,
      };

      const prevRf = prevRfNodesByIdRef.current.get(comp.id);
      const nodeToUse = prevRf && isSameBuiltFlowNode(prevRf, built) ? prevRf : built;
      if (nodeToUse === built) {
        prevRfNodesByIdRef.current.set(comp.id, built);
      }
      return nodeToUse;
    });

    // The generated legend, appended as the viewer appends it. It is rebuilt every time, so it
    // keeps the previous object while what it says and where it sits have not changed.
    const legend = projectLegendNode(view);
    const previousLegend = prevLegendNodeRef.current;
    const legendNode =
      legend && previousLegend && sameLegendNode(previousLegend, legend) ? previousLegend : legend;
    prevLegendNodeRef.current = legendNode;
    // The changes view's ghosts: projected from the base, after the live nodes they may nest in.
    const ghosts = ghostView
      ? projectNodes(
          ghostView,
          { ...ctx, resolvedComponents: { ...ghostView.components, ...ctx.resolvedComponents } },
          EDITOR_PROJECTION,
          resolveNodeDescriptor,
        ).map((node) => ({ ...versionGhostOverlay(node), zIndex: (node.zIndex ?? 0) - 1 }))
      : [];
    const withGhosts = ghosts.length > 0 ? [...nextNodes, ...ghosts] : nextNodes;
    const allNodes = legendNode ? [...withGhosts, legendNode] : withGhosts;

    const prevArr = prevNodesArrayRef.current;
    if (
      allNodes.length === prevArr.length &&
      allNodes.length > 0 &&
      allNodes.every((node, index) => node === prevArr[index])
    ) {
      return prevArr;
    }
    if (allNodes.length === 0) {
      prevNodesArrayRef.current = EMPTY_CANVAS_NODE_LIST;
      return EMPTY_CANVAS_NODE_LIST;
    }
    prevNodesArrayRef.current = allNodes;
    return allNodes;
  }, [
    diagramVersionState,
    kindMarkerSets,
    dataCtx,
    nodeCtxPlayback,
    view,
    isNodeHiddenByTagFilter,
    pendingNodeIds,
    pendingRemovedIds,
    versionChanges,
    ghostView,
    isCanvasLocked,
  ]);
}
