import { getViewportForBounds, type ReactFlowInstance } from "@xyflow/react";
import { CANVAS_MIN_ZOOM, FIT_VIEW_DURATION_MS, FIT_VIEW_PADDING } from "../canvas.constants";
import type { CanvasVisualState } from "../hooks/useCanvasVisualState";

import { getCachedCanvasSnapshot, useDiagramStore } from "@/features/diagram";
import { layoutSizeOf } from "../layout/fromDiagram";
import { useCanvasSelectionStore } from "../hooks/useCanvasSelectionStore";
import { useFocusTrailStore } from "./focusTrail.store";

type FocusVisualState = Pick<
  CanvasVisualState,
  "setSelectedNodeId" | "setSelectedNodeIds" | "setSelectedEdgeId"
>;

type TrailVisualState = FocusVisualState &
  Pick<CanvasVisualState, "selectedNodeId" | "selectedNodeIds" | "selectedEdgeId">;

const FOCUS_MAX_ZOOM = 1;

/** A rectangle in flow coordinates. */
export interface FlowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Whether every rectangle is wholly on screen, for a viewport `[x, y, zoom]` over a canvas of
 * `width` × `height` pixels. Nothing to show counts as shown.
 */
export function allInView(
  rects: readonly FlowRect[],
  [x, y, zoom]: readonly [number, number, number],
  width: number,
  height: number,
): boolean {
  const left = -x / zoom;
  const top = -y / zoom;
  const right = left + width / zoom;
  const bottom = top + height / zoom;
  return rects.every(
    (r) => r.x >= left && r.y >= top && r.x + r.width <= right && r.y + r.height <= bottom,
  );
}

/**
 * Brings these components into view unless all of them already are, so the reader's pan and
 * zoom stay while what is pointed at is on screen. `size` is the canvas's, in pixels.
 */
export function frameUnlessInView(
  reactFlow: ReactFlowInstance,
  componentIds: readonly string[],
  size: { width: number; height: number },
): void {
  const ids = componentIds.filter((id) => reactFlow.getNode(id));
  const rects = ids.flatMap((id) => {
    const node = reactFlow.getInternalNode(id);
    const { width, height } = node?.measured ?? {};
    if (!node || width === undefined || height === undefined) return [];
    return [{ ...node.internals.positionAbsolute, width, height }];
  });
  const { x, y, zoom } = reactFlow.getViewport();
  if (!allInView(rects, [x, y, zoom], size.width, size.height)) frameComponents(reactFlow, ids);
}

/** Moves the viewport onto these components, never zooming past 1:1. Selection is untouched. */
export function frameComponents(
  reactFlow: ReactFlowInstance,
  componentIds: readonly string[],
): void {
  if (componentIds.length === 0) return;
  void reactFlow.fitView({
    nodes: componentIds.map((id) => ({ id })),
    duration: FIT_VIEW_DURATION_MS,
    padding: FIT_VIEW_PADDING,
    maxZoom: FOCUS_MAX_ZOOM,
  });
}

export function focusComponentsOnCanvas(
  reactFlow: ReactFlowInstance,
  visualState: FocusVisualState,
  componentIds: string[],
): void {
  if (componentIds.length === 0) return;

  visualState.setSelectedNodeIds(new Set(componentIds));
  visualState.setSelectedNodeId(componentIds[0] ?? null);
  visualState.setSelectedEdgeId(null);

  frameComponents(reactFlow, componentIds);
}

/**
 * A "go to" jump from the inspector: remembers the selection and viewport it leaves on the focus
 * trail, then focuses the target. Nothing is remembered when nothing is selected or the target
 * already is the selection's primary.
 */
export function navigateToComponent(
  reactFlow: ReactFlowInstance,
  visualState: TrailVisualState,
  componentId: string,
  nameOf: (id: string) => string,
): void {
  const { selectedNodeId, selectedNodeIds, selectedEdgeId } = visualState;
  const primary = selectedNodeId ?? selectedEdgeId;
  if (primary !== null && primary !== componentId) {
    const nodeIds = [...selectedNodeIds];
    if (selectedNodeId !== null)
      nodeIds.sort((a, b) => Number(b === selectedNodeId) - Number(a === selectedNodeId));
    useFocusTrailStore.getState().push({
      nodeIds,
      edgeIds: selectedEdgeId !== null ? [selectedEdgeId] : [],
      viewport: reactFlow.getViewport(),
      label: nameOf(primary),
    });
  }
  focusComponentsOnCanvas(reactFlow, visualState, [componentId]);
}

/**
 * Undoes the last `navigateToComponent`: puts back its selection and viewport. Elements that are
 * gone are skipped; an entry with nothing left is discarded and the one before it is used.
 */
export function goBackInFocusTrail(
  reactFlow: ReactFlowInstance,
  visualState: FocusVisualState,
): boolean {
  const trail = useFocusTrailStore.getState();
  for (let entry = trail.pop(); entry; entry = trail.pop()) {
    const nodeIds = entry.nodeIds.filter((id) => reactFlow.getNode(id));
    const edgeIds = entry.edgeIds.filter((id) => reactFlow.getEdge(id));
    if (nodeIds.length === 0 && edgeIds.length === 0) continue;
    if (nodeIds.length > 0) {
      visualState.setSelectedNodeIds(new Set(nodeIds));
      visualState.setSelectedNodeId(nodeIds[0] ?? null);
      visualState.setSelectedEdgeId(null);
    } else {
      visualState.setSelectedNodeIds(new Set());
      visualState.setSelectedNodeId(null);
      visualState.setSelectedEdgeId(edgeIds[0] ?? null);
    }
    void reactFlow.setViewport(entry.viewport, { duration: FIT_VIEW_DURATION_MS });
    return true;
  }
  return false;
}

/**
 * Selects what a duplicate just created and brings it into view. The new nodes are not on the
 * canvas yet when the store write returns, so the viewport is sent to where the diagram puts them.
 */
export function focusDuplicatedNodes(
  reactFlow: ReactFlowInstance,
  newIds: readonly string[],
): void {
  if (newIds.length === 0) return;
  // A duplicated group's children come with it; the group is what gets the focus.
  const { activeDiagramId, diagrams } = useDiagramStore.getState();
  const diagram = activeDiagramId ? diagrams[activeDiagramId] : undefined;
  const components = diagram ? getCachedCanvasSnapshot(diagram).components : {};
  const copied = new Set(newIds);
  const roots = newIds.filter((id) => {
    const parentId = components[id]?.parentId;
    return !parentId || !copied.has(parentId);
  });
  const keep = new Set(roots);
  // The store is the one source of `selected`; writing it into React Flow as well would queue a
  // `replace` that lands after the store render and undoes it.
  const selection = useCanvasSelectionStore.getState();
  selection.setSelectedEdgeIds(new Set());
  selection.setSelectedNodeIds(keep);
  selection.setSelectedNodeId(roots[0] ?? null);
  useFocusTrailStore.getState().clear();

  // The viewport goes to the copy where it now sits. Its box
  // comes from the diagram, not from React Flow: the nodes are not drawn or measured yet.
  const nodeLayouts = diagram ? getCachedCanvasSnapshot(diagram).nodeLayouts : {};
  const boxes = roots.flatMap((id) => {
    const component = components[id];
    const layout = nodeLayouts[id];
    if (!component || !layout) return [];
    const parentLayout = component.parentId ? nodeLayouts[component.parentId] : undefined;
    const { width, height } = layoutSizeOf(component, nodeLayouts, undefined, components);
    return [
      { x: layout.x + (parentLayout?.x ?? 0), y: layout.y + (parentLayout?.y ?? 0), width, height },
    ];
  });
  if (boxes.length === 0) return;
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  const bottom = Math.max(...boxes.map((b) => b.y + b.height));
  const bounds = { x: left, y: top, width: right - left, height: bottom - top };
  const canvas = document.querySelector<HTMLElement>(".react-flow");
  const width = canvas?.clientWidth ?? 0;
  const height = canvas?.clientHeight ?? 0;
  if (width === 0 || height === 0) {
    void reactFlow.setCenter(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2, {
      zoom: reactFlow.getViewport().zoom,
      duration: FIT_VIEW_DURATION_MS,
    });
    return;
  }
  // The same framing as finding the element with search: fit it with the usual margin, never past
  // 1:1, whatever zoom the author was at.
  const viewport = getViewportForBounds(
    bounds,
    width,
    height,
    CANVAS_MIN_ZOOM,
    FOCUS_MAX_ZOOM,
    FIT_VIEW_PADDING,
  );
  void reactFlow.setViewport(viewport, { duration: FIT_VIEW_DURATION_MS });
}
