import type { Component } from "@/features/diagram/model/component.types";
import type { Connection } from "@/features/diagram/model/connection.types";
import type { EdgeLayout, NodeLayout } from "@/features/diagram/model/layout.types";
import type { AppliedLayout } from "./applyLayout";

/** How far a position may differ and still count as the same place. */
const SAME_PLACE = 0.5;

export interface KeepManualRoutesInput {
  connections: readonly Connection[];
  edgeLayouts: Record<string, EdgeLayout>;
  components: Record<string, Component>;
  /** The positions stored now, relative to each element's parent. */
  nodeLayouts: Record<string, NodeLayout>;
  /** What the arrangement is about to write. */
  layouts: readonly AppliedLayout[];
  /** Restrict to these connections (the ones the arrangement redraws). Absent: all of them. */
  within?: ReadonlySet<string>;
}

/**
 * The connections whose hand-drawn route an arrangement leaves as it is: drawn by the author
 * (`EdgeLayout.manual`), with a route stored, and with both ends — and every container around
 * them — staying where they are. A route is a list of absolute points, so one whose end moved
 * would describe a path to where the element used to be; that one is redrawn.
 */
export function keptManualRoutes(input: KeepManualRoutesInput): Set<string> {
  const { components, nodeLayouts } = input;
  const target = new Map(input.layouts.map((layout) => [layout.elementId, layout]));

  const staysPut = (elementId: string): boolean => {
    const seen = new Set<string>();
    let id: string | null = elementId;
    while (id !== null && !seen.has(id)) {
      seen.add(id);
      const next = target.get(id);
      const now = nodeLayouts[id];
      if (
        next &&
        now &&
        (Math.abs(next.x - now.x) > SAME_PLACE || Math.abs(next.y - now.y) > SAME_PLACE)
      ) {
        return false;
      }
      id = components[id]?.parentId ?? null;
    }
    return true;
  };

  const kept = new Set<string>();
  for (const connection of input.connections) {
    if (input.within && !input.within.has(connection.id)) continue;
    const layout = input.edgeLayouts[connection.id];
    if (!layout?.manual || !layout.points?.length) continue;
    if (staysPut(connection.sourceId) && staysPut(connection.targetId)) kept.add(connection.id);
  }
  return kept;
}
