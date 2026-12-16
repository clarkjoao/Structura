import type { Node } from "@xyflow/react";
import type { Diagram, DiagramModel } from "@/features/diagram";
import { isPanelComponent } from "@/features/diagram/model";
import { getCachedCanvasSnapshot } from "@/features/diagram/utils";
import { getCenterOfNodes, getCopyableIds } from "../hooks/keyboard/helpers";
import { layoutSizeOf } from "../layout/fromDiagram";
import { planDuplicatePosition, type PlacementRect } from "./duplicatePlacement";

export interface DuplicateSelectionParams {
  diagram: Diagram | DiagramModel;
  nodes: Node[];
  copyToClipboard: (ids: string[]) => void;
  pasteFromClipboard: (
    position?: { x: number; y: number },
    options?: { preserveParentWhenMissing?: boolean },
  ) => string[];
}

/**
 * Full-fidelity duplicate via clipboard (same path as Cmd/Ctrl+D).
 *
 * When every selected node is a child of the same panel, paste keeps that
 * parent even though the panel itself was not copied.
 *
 * A selection that holds a panel is placed beside the original instead (`planDuplicatePosition`),
 * so the copy never lands on the group it came from.
 *
 * @example
 * const newIds = duplicateSelection({ diagram, nodes, copyToClipboard, pasteFromClipboard });
 */
export function duplicateSelection({
  diagram,
  nodes,
  copyToClipboard,
  pasteFromClipboard,
}: DuplicateSelectionParams): string[] {
  const ids = getCopyableIds(diagram, nodes);
  if (ids.length === 0) return [];

  const canvasSnapshot = getCachedCanvasSnapshot(diagram);
  const originalSelectedIds = nodes
    .map((node) => node.id)
    .filter((id) => Boolean(canvasSnapshot.components[id]));
  const originalSelectedComponents = originalSelectedIds
    .map((id) => canvasSnapshot.components[id])
    .filter((component): component is NonNullable<typeof component> => Boolean(component));
  const parentIds = new Set(
    originalSelectedComponents
      .map((component) => component.parentId)
      .filter((parentId): parentId is string => Boolean(parentId)),
  );
  const allChildrenOfSamePanel =
    parentIds.size === 1 &&
    originalSelectedComponents.every((component) => component.parentId !== null) &&
    !originalSelectedComponents.some((component) => isPanelComponent(component));

  copyToClipboard(ids);
  if (originalSelectedComponents.some((component) => isPanelComponent(component))) {
    const beside = positionBesideSelection(diagram, nodes, ids);
    if (beside) return pasteFromClipboard(beside);
  }
  const center = getCenterOfNodes(diagram, allChildrenOfSamePanel ? originalSelectedIds : ids);
  return allChildrenOfSamePanel
    ? pasteFromClipboard(center, { preserveParentWhenMissing: true })
    : pasteFromClipboard(center);
}

/**
 * The top-left for a copy of `ids` that sits beside the originals, or null when there is nothing
 * to measure. Only the selected top-level nodes (those whose parent is not copied too) bound the
 * copy: their children travel with them.
 */
function positionBesideSelection(
  diagram: Diagram | DiagramModel,
  nodes: Node[],
  ids: string[],
): { x: number; y: number } | null {
  const { components, nodeLayouts } = getCachedCanvasSnapshot(diagram);
  const copied = new Set(ids);
  const measured = new Map(
    nodes.flatMap((node) =>
      node.measured?.width && node.measured.height
        ? [[node.id, { width: node.measured.width, height: node.measured.height }] as const]
        : [],
    ),
  );
  const rectOf = (id: string): PlacementRect | null => {
    const component = components[id];
    const layout = nodeLayouts[id];
    if (!component || !layout) return null;
    const parentLayout = component.parentId ? nodeLayouts[component.parentId] : undefined;
    const { width, height } = layoutSizeOf(component, nodeLayouts, measured, components);
    return {
      x: layout.x + (parentLayout?.x ?? 0),
      y: layout.y + (parentLayout?.y ?? 0),
      width,
      height,
    };
  };

  const roots = ids.filter((id) => {
    const parentId = components[id]?.parentId;
    return !parentId || !copied.has(parentId);
  });
  const rects = roots.flatMap((id) => rectOf(id) ?? []);
  if (rects.length === 0) return null;
  const left = Math.min(...rects.map((r) => r.x));
  const top = Math.min(...rects.map((r) => r.y));
  const bounds = {
    x: left,
    y: top,
    width: Math.max(...rects.map((r) => r.x + r.width)) - left,
    height: Math.max(...rects.map((r) => r.y + r.height)) - top,
  };
  const occupied = Object.values(components).flatMap((component) =>
    component.parentId || copied.has(component.id) ? [] : (rectOf(component.id) ?? []),
  );
  return planDuplicatePosition({ bounds, occupied, direction: diagram.direction });
}
