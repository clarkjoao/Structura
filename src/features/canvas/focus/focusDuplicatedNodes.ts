import { getViewportForBounds, type ReactFlowInstance } from "@xyflow/react";
import { CANVAS_MIN_ZOOM, FIT_VIEW_DURATION_MS, FIT_VIEW_PADDING } from "../canvas.constants";
import { getCachedCanvasSnapshot } from "@/features/diagram/utils";
import { useDiagramStore } from "@/features/diagram/store";
import { layoutSizeOf } from "../layout/fromDiagram";
import { useCanvasSelectionStore } from "../hooks/useCanvasSelectionStore";
import { FOCUS_MAX_ZOOM } from "./focusComponents";
import { useFocusTrailStore } from "./focusTrail.store";

/**
 * The editor's side of focusing: it reads the active diagram from the editor's store, so it lives
 * apart from `focusComponents`, which the read-only viewer imports (ADR-0020).
 */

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
