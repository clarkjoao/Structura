import type { Component, Connection } from "@/features/diagram";
import { handleSpecFor } from "../nodes/node-types/registry";
import type { DiagramDirection } from "@/features/diagram/model/diagram.types";
import {
  BOTTOM_SOURCE_HANDLE_ID,
  BOTTOM_TARGET_HANDLE_ID,
  sourceCrossWay,
  targetCrossWay,
  TOP_SOURCE_HANDLE_ID,
  singleIncomingTargetHandleId,
  slotCountFor,
  SPREAD_HANDLES,
  TOP_TARGET_HANDLE_ID,
} from "../nodes/node-types/handle-spec";

/**
 * Handle sides are fixed, by design.
 *
 * A diagram reads along its declared axis — left to right, or top to bottom
 * (ADR-0013) — and the handles are what enforce that reading: **left is input
 * only, right is output only** (top and bottom in a top-to-bottom diagram), on
 * every node, whatever its position. An edge leaves its source on the output
 * side and arrives at its target on the input side — always. Only the slot
 * within a side varies.
 *
 * Do not derive the side from the node positions. The edge states the direction;
 * position only complements it. Deriving the side means dragging a node silently
 * rewires which handles an existing edge uses, so the picture rearranges itself
 * under the user, and a deliberate back-edge — a loop, a retry, a write-back to
 * a store drawn further left — stops reading as one. Same contract as draw.io:
 * the connection owns its endpoints.
 *
 * The one extension is on the flowchart shapes (`verticalSides`): an edge may
 * also use the cross axis — leave from the bottom and arrive on the top in a
 * left-to-right diagram, right and left in a top-to-bottom one. That is still
 * the edge's choice, stored on the connection as an absolute side when the user
 * drew it from or to those handles, and nothing here looks at geometry.
 */

export { singleIncomingTargetHandleId };

export interface HandleAssignment {
  connId: string;
  sourceHandle: string;
  targetHandle: string;
}

export interface ConnectionCounts {
  incoming: number;
  outgoing: number;
}

// Lives with the rest of what the canvas shows, in the pure view module; kept
// exported here for the editor's existing imports.
export { buildPanelIds } from "../core/resolveViewSnapshot";

export function buildConnectionCountPerNode(
  connections: Connection[],
): Record<string, ConnectionCounts> {
  const counts: Record<string, ConnectionCounts> = {};
  for (const conn of connections) {
    if (!counts[conn.sourceId]) counts[conn.sourceId] = { incoming: 0, outgoing: 0 };
    if (!counts[conn.targetId]) counts[conn.targetId] = { incoming: 0, outgoing: 0 };
    counts[conn.sourceId].outgoing += 1;
    counts[conn.targetId].incoming += 1;
  }
  return counts;
}

function resolveHandleIndex(
  connId: string,
  order: string[] | undefined,
  usageCount: number,
  slotCount: number,
): number {
  if (order?.length) {
    const orderIdx = order.indexOf(connId);
    return orderIdx !== -1 ? Math.min(orderIdx, slotCount - 1) : usageCount % slotCount;
  }
  return usageCount % slotCount;
}

export function buildEdgeHandleAssignments(
  connections: Connection[],
  connectionCountPerNode: Record<string, ConnectionCounts>,
  components: Record<string, Component>,
  direction: DiagramDirection = "LR",
): HandleAssignment[] {
  const sourceUsage: Record<string, number> = {};
  const targetUsage: Record<string, number> = {};

  return connections.map((conn) => {
    // The slot has to name a handle the node will render, so the cap comes from
    // what the type declares rather than from `MAX_HANDLES` for everybody. A
    // component missing from the map is a dangling endpoint, not a new type, so
    // it keeps the general spec.
    const sourceComp = components[conn.sourceId];
    const targetComp = components[conn.targetId];
    const sourceSpec = sourceComp ? handleSpecFor(sourceComp) : SPREAD_HANDLES;
    const targetSpec = targetComp ? handleSpecFor(targetComp) : SPREAD_HANDLES;

    const outCount = slotCountFor(
      sourceSpec.outgoing,
      connectionCountPerNode[conn.sourceId]?.outgoing ?? 1,
    );

    const usesSingleIncomingHandle = targetSpec.incoming === "shared";
    const inCount = slotCountFor(
      targetSpec.incoming,
      connectionCountPerNode[conn.targetId]?.incoming ?? 1,
    );

    const srcOrder = components[conn.sourceId]?.handleOrder?.outgoing;
    const tgtOrder = components[conn.targetId]?.handleOrder?.incoming;

    const sIdx = resolveHandleIndex(conn.id, srcOrder, sourceUsage[conn.sourceId] ?? 0, outCount);
    const tIdx = resolveHandleIndex(conn.id, tgtOrder, targetUsage[conn.targetId] ?? 0, inCount);

    sourceUsage[conn.sourceId] = (sourceUsage[conn.sourceId] ?? 0) + 1;
    targetUsage[conn.targetId] = (targetUsage[conn.targetId] ?? 0) + 1;

    // Sides are fixed: out of the output side, into the input side. Only the
    // slot varies — unless the edge itself asked for the cross axis the node
    // renders. A stored side that is this direction's main axis (a "bottom"
    // in a top-to-bottom diagram) is just the default.
    const leaves = sourceSpec.verticalSides ? sourceCrossWay(conn.sourceSide, direction) : null;
    const enters = targetSpec.verticalSides ? targetCrossWay(conn.targetSide, direction) : null;
    return {
      connId: conn.id,
      sourceHandle:
        leaves === "forward"
          ? BOTTOM_SOURCE_HANDLE_ID
          : leaves === "back"
            ? TOP_SOURCE_HANDLE_ID
            : `source-${sIdx}`,
      targetHandle:
        enters === "forward"
          ? TOP_TARGET_HANDLE_ID
          : enters === "back"
            ? BOTTOM_TARGET_HANDLE_ID
            : usesSingleIncomingHandle
              ? singleIncomingTargetHandleId(conn.targetId)
              : `target-${tIdx}`,
    };
  });
}

export function buildEffectiveHandleOrder(
  assignments: HandleAssignment[],
  connections: Connection[],
): Record<string, { incoming: string[]; outgoing: string[] }> {
  const result: Record<string, { incoming: string[]; outgoing: string[] }> = {};
  const connMap = new Map(connections.map((c) => [c.id, c]));

  for (const a of assignments) {
    const conn = connMap.get(a.connId);
    if (!conn) continue;

    const sourceSlot = /^source-(\d+)$/.exec(a.sourceHandle);
    const targetSlot = /^target-(\d+)$/.exec(a.targetHandle);
    const sIdx = sourceSlot ? parseInt(sourceSlot[1], 10) : 0;
    const tIdx = targetSlot ? parseInt(targetSlot[1], 10) : 0;

    if (!result[conn.sourceId]) result[conn.sourceId] = { incoming: [], outgoing: [] };
    if (!result[conn.targetId]) result[conn.targetId] = { incoming: [], outgoing: [] };

    // A vertical side is not one of the ordered slots down the left or right.
    if (a.sourceHandle !== BOTTOM_SOURCE_HANDLE_ID && a.sourceHandle !== TOP_SOURCE_HANDLE_ID)
      result[conn.sourceId].outgoing[sIdx] = conn.id;
    if (a.targetHandle !== TOP_TARGET_HANDLE_ID && a.targetHandle !== BOTTOM_TARGET_HANDLE_ID)
      result[conn.targetId].incoming[tIdx] = conn.id;
  }
  return result;
}

type HandleOrder = { incoming: string[]; outgoing: string[] };

function sameSlots(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * `next`, with every node's entry replaced by the one in `previous` when its
 * slots are unchanged — and `previous` itself when no entry changed.
 *
 * The order is rebuilt on every store write, and each node's entry lands on its
 * `data.handleOrder`. A new object per node defeated the node identity cache, so
 * moving one node re-rendered every connected node on the canvas (434 of them
 * on the large-diagram fixture).
 */
export function stabilizeHandleOrder(
  previous: Readonly<Record<string, HandleOrder>>,
  next: Record<string, HandleOrder>,
): Record<string, HandleOrder> {
  let changed = Object.keys(previous).length !== Object.keys(next).length;
  for (const id of Object.keys(next)) {
    const before = previous[id];
    const after = next[id]!;
    if (
      before &&
      sameSlots(before.incoming, after.incoming) &&
      sameSlots(before.outgoing, after.outgoing)
    ) {
      next[id] = before;
    } else {
      changed = true;
    }
  }
  return changed ? next : (previous as Record<string, HandleOrder>);
}
