import type { Component } from "@/features/diagram/model/component.types";
import type { Connection } from "@/features/diagram/model/connection.types";
import type { DiagramDirection } from "@/features/diagram/model/diagram.types";
import type { NodeLayout } from "@/features/diagram/model/layout.types";
import { DEFAULT_NODE_H, DEFAULT_NODE_W } from "@/features/diagram/model/layout.constants";
import type { LayoutEdgeEffects } from "@/features/diagram/store/actions.types";
import { isTopToBottom } from "./axis";

/**
 * "Reroute edges": the edges are redrawn and their attachments reordered, and no element moves.
 *
 * The slots an edge takes along a node's side (`Component.handleOrder`) decide where its line
 * leaves or arrives. Left as they were assigned, two edges whose far ends sit in the opposite
 * order cross right at the node. Sorting each side by where the other end is — the barycentre
 * ordering layered layouts use — removes those crossings without touching a position, and the
 * stored routes (which were drawn for the old slots) are cleared so the default route follows the
 * new ones.
 *
 * The reading direction holds: only the order along a side changes, never the side
 * (AGENTS.md, ADR-0013). An edge the user put on the cross-axis handles (`sourceSide` /
 * `targetSide`) is on another handle and keeps its place.
 */
export interface RerouteInput {
  components: Record<string, Component>;
  connections: readonly Connection[];
  nodeLayouts: Record<string, NodeLayout>;
  direction?: DiagramDirection;
  /** The edges to reroute. Absent: every edge. */
  connectionIds?: ReadonlySet<string>;
}

export interface ReroutePlan {
  effects: LayoutEdgeEffects;
  /** How many connections were redrawn. */
  rerouted: number;
}

interface Centre {
  /** Along the reading direction. */
  main: number;
  /** Across it: where an edge's slot is ordered. */
  cross: number;
}

function centresOf(
  components: Record<string, Component>,
  nodeLayouts: Record<string, NodeLayout>,
  direction: DiagramDirection | undefined,
): Map<string, Centre> {
  const origin = (id: string, seen: Set<string>): { x: number; y: number } => {
    const layout = nodeLayouts[id];
    if (!layout || seen.has(id)) return { x: 0, y: 0 };
    seen.add(id);
    const parentId = components[id]?.parentId;
    const parent = parentId ? origin(parentId, seen) : { x: 0, y: 0 };
    return { x: parent.x + layout.x, y: parent.y + layout.y };
  };
  const vertical = isTopToBottom(direction);
  const centres = new Map<string, Centre>();
  for (const id of Object.keys(components)) {
    const layout = nodeLayouts[id];
    if (!layout) continue;
    const at = origin(id, new Set());
    const x = at.x + (layout.width ?? DEFAULT_NODE_W) / 2;
    const y = at.y + (layout.height ?? DEFAULT_NODE_H) / 2;
    centres.set(id, vertical ? { main: y, cross: x } : { main: x, cross: y });
  }
  return centres;
}

export function planReroute(input: RerouteInput): ReroutePlan {
  const { components, connections, connectionIds } = input;
  const centres = centresOf(components, input.nodeLayouts, input.direction);

  const inScope = connections.filter((c) => !connectionIds || connectionIds.has(c.id));
  const touched = new Set<string>();
  for (const connection of inScope) {
    touched.add(`${connection.sourceId}:outgoing`);
    touched.add(`${connection.targetId}:incoming`);
  }

  // Every edge that attaches on a side, not only the rerouted ones: the order is of the side.
  const bySide = new Map<string, Array<{ id: string; other: string }>>();
  for (const connection of connections) {
    if (!centres.has(connection.sourceId) || !centres.has(connection.targetId)) continue;
    if (!connection.sourceSide) {
      const key = `${connection.sourceId}:outgoing`;
      if (touched.has(key)) {
        bySide.set(key, [
          ...(bySide.get(key) ?? []),
          { id: connection.id, other: connection.targetId },
        ]);
      }
    }
    if (!connection.targetSide) {
      const key = `${connection.targetId}:incoming`;
      if (touched.has(key)) {
        bySide.set(key, [
          ...(bySide.get(key) ?? []),
          { id: connection.id, other: connection.sourceId },
        ]);
      }
    }
  }

  const handleOrders: LayoutEdgeEffects["handleOrders"][number][] = [];
  for (const [key, edges] of bySide) {
    const [componentId, side] = key.split(":") as [string, "incoming" | "outgoing"];
    const sorted = [...edges].sort((a, b) => {
      const ca = centres.get(a.other)!;
      const cb = centres.get(b.other)!;
      return ca.cross - cb.cross || ca.main - cb.main || a.id.localeCompare(b.id);
    });
    handleOrders.push({ componentId, side, connectionIds: sorted.map((edge) => edge.id) });
  }

  return {
    effects: { handleOrders, resetConnectionIds: inScope.map((c) => c.id), routes: [] },
    rerouted: inScope.length,
  };
}
