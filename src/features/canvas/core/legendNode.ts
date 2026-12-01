import type { Node } from "@xyflow/react";
import {
  applyLegendOverrides,
  buildLegend,
  isLegendEmpty,
  type LegendModel,
  type LegendWithOverrides,
} from "@/features/diagram/utils/legend";
import type { LegendOverride } from "@/features/diagram/model";
import type { ViewSnapshot } from "./resolveViewSnapshot";
import { DEFAULT_NODE_H } from "@/features/diagram/model/layout.constants";

/** The React Flow type, and the id, of the generated legend. It is not an element of the diagram. */
export const LEGEND_NODE_TYPE = "diagram-legend";
export const LEGEND_NODE_ID = "__diagram-legend__";

/** What the legend node is handed: the visible legend and the overrides that name it. */
export interface LegendNodeData {
  legend: LegendModel;
  overrides?: Readonly<Record<string, LegendOverride>>;
}

/** Room between the diagram and its legend. */
const LEGEND_GAP = 80;

/**
 * What the legend says of this view, the author's overrides applied: shared by the editor's node
 * and the viewer's overlay, so the two never disagree.
 */
export function legendOfView(view: ViewSnapshot): LegendWithOverrides {
  const shown = new Set(view.nodes.filter((n) => !n.isHidden).map((n) => n.component.id));
  return applyLegendOverrides(
    buildLegend(view.components, shown, view.shownConnections),
    view.legendOverrides,
  );
}

/**
 * The legend as a node, under the diagram and aligned with its left edge, when the diagram asks
 * for it (`showLegend === true`). Only the editor draws it — the viewer shows an overlay instead.
 * Its place is derived, never stored, so there is nothing to drag or to save.
 */
export function projectLegendNode(view: ViewSnapshot): Node | null {
  if (!view.showLegend) return null;
  const { visible } = legendOfView(view);
  if (isLegendEmpty(visible)) return null;
  const roots = view.nodes.filter((n) => !n.isHidden && !n.isChild && n.layout);
  if (roots.length === 0) return null;
  const left = Math.min(...roots.map((n) => n.layout?.x ?? 0));
  const bottom = Math.max(
    ...roots.map((n) => (n.layout?.y ?? 0) + (n.layout?.height ?? DEFAULT_NODE_H)),
  );
  const data: LegendNodeData = {
    legend: visible,
    ...(view.legendOverrides && { overrides: view.legendOverrides }),
  };
  return {
    id: LEGEND_NODE_ID,
    type: LEGEND_NODE_TYPE,
    position: { x: left, y: bottom + LEGEND_GAP },
    data: data as unknown as Record<string, unknown>,
    draggable: false,
    selectable: false,
    connectable: false,
    focusable: false,
    deletable: false,
    zIndex: 0,
  };
}
