import type { LayoutGraph, LayoutResult } from "./contract";
import { useDiagramStore } from "@/features/diagram/store";
import type { DiagramDirection, DiagramStore, EdgeLayout } from "@/features/diagram";
import type { LayoutEdgeEffects } from "@/features/diagram/store/actions.types";
import {
  edgeLayoutsFromLayoutResult,
  type EdgeLayoutsFromResultOptions,
} from "./edgeLayoutsFromLayoutResult";
import { isTopToBottom, transposeGraph, transposePoint, transposeResult } from "./axis";

/**
 * Parameters for the unified layout applicator.
 *
 * `diagramId` is null when there is no active diagram — the function still
 * applies positions via `applyAutoLayout`, but skips edge effects.
 */
export type ApplyLayoutResultOptions = EdgeLayoutsFromResultOptions & {
  /**
   * The diagram's reading direction. Top-to-bottom routes are computed in the
   * mirrored graph the layout ran in (`axis.ts`) and reflected back.
   */
  direction?: DiagramDirection;
  /**
   * The store to write to. Absent is the app's; the embed preview arranges in a
   * throwaway store of its own (`src/embed/arrange.ts`).
   */
  store?: { getState: () => DiagramStore };
  /**
   * Connections whose stored route is left alone: not cleared, not rewritten, and the handle
   * slots of the sides they attach to are kept (`keptManualRoutes`).
   */
  keepConnectionIds?: ReadonlySet<string>;
};

/** Identity, so the common case pays nothing for the generation path's mapping. */
const identity = (id: string): string | undefined => id;

/**
 * The three post-layout steps, in one place, so they cannot drift apart.
 *
 * Every consumer of `layout()` repeats this sequence after getting the result:
 *
 *   1. write positions via `applyAutoLayout`  ← the caller owns the `toAppliedLayouts` call
 *   2. write ELK's handle ordering into every node's `handleOrder`
 *   3. write handle-aligned ELK corridors as edge control points, and each
 *      label's offset to where ELK placed it
 *
 * (2) and (3) are one store write (`applyLayoutEdges`).
 *
 * Separating positions from (2) and (3) allows the caller to pass their own
 * offset (`toAppliedLayouts(graph, result, resizable, offset)`) without
 * duplicating the edge-writing logic.
 *
 * This function does NOT call `applyAutoLayout` — the caller already does that.
 * It only handles the edge effects.
 */
export function applyLayoutResultEdges(
  graph: LayoutGraph,
  result: LayoutResult,
  diagramId: string | null,
  options: ApplyLayoutResultOptions = {},
): void {
  const { edgeIds = null, resetPaths = false } = options;
  const keep = options.keepConnectionIds;
  const nodeIdOf = options.idMap?.node ?? identity;
  const edgeIdOf = options.idMap?.edge ?? identity;

  if (diagramId === null) return;

  const store = (options.store ?? useDiagramStore).getState();

  const inScope =
    edgeIds === null ? graph.edges : graph.edges.filter((edge) => edgeIds.has(edge.id));
  // A route the author drew and the arrangement leaves: neither redrawn nor re-attached.
  const kept = inScope.filter((edge) => keep?.has(edgeIdOf(edge.id) ?? edge.id));
  const edgesToStyle = kept.length === 0 ? inScope : inScope.filter((edge) => !kept.includes(edge));
  const keptEnds = new Set<string>();
  for (const edge of kept) {
    keptEnds.add(`${edge.sourceId}:outgoing`);
    keptEnds.add(`${edge.targetId}:incoming`);
  }

  const handleOrders: LayoutEdgeEffects["handleOrders"][number][] = [];
  for (const node of graph.nodes) {
    const storeNodeId = nodeIdOf(node.id);
    if (storeNodeId === undefined) continue;
    for (const side of ["outgoing", "incoming"] as const) {
      // The slots of a side a kept route attaches to stay as they are, or its end would drift.
      if (keptEnds.has(`${node.id}:${side}`)) continue;
      const ordering = result.handleOrder[side].get(node.id);
      if (!ordering?.length) continue;
      const storeOrdering = ordering.map(edgeIdOf).filter((id): id is string => id !== undefined);
      if (storeOrdering.length === 0) continue;
      handleOrders.push({ componentId: storeNodeId, side, connectionIds: storeOrdering });
    }
  }

  const resetConnectionIds: string[] = [];
  for (const edge of edgesToStyle) {
    const storeEdgeId = edgeIdOf(edge.id);
    if (storeEdgeId !== undefined) resetConnectionIds.push(storeEdgeId);
  }

  const routes: LayoutEdgeEffects["routes"][number][] = [];
  if (!resetPaths) {
    const layouts = edgeLayoutsInDirection(graph, result, { ...options, resetPaths: false });
    const connections = store.diagrams?.[diagramId]?.snapshot?.connections ?? {};
    for (const edge of edgesToStyle) {
      const storeEdgeId = edgeIdOf(edge.id);
      if (storeEdgeId === undefined) continue;
      // ELK routes every edge out of the right and into the left. An edge the user
      // put on a top or bottom handle would be forced through that corridor, so it
      // keeps the default route, which starts from the handle it actually uses.
      const conn = connections[storeEdgeId];
      if (conn?.sourceSide || conn?.targetSide) continue;
      const points = layouts[storeEdgeId]?.points ?? [];
      if (points.length === 0) continue;
      const labelOffset = layouts[storeEdgeId]?.labelOffset;
      routes.push({
        connectionId: storeEdgeId,
        points,
        ...(labelOffset !== undefined && { labelOffset }),
      });
    }
  }

  // One `set()` for every edge: one per edge cost ~2 s on a 700-edge diagram,
  // each one copying the workspace and notifying every subscriber.
  store.applyLayoutEdges(diagramId, { handleOrders, resetConnectionIds, routes });
}

/**
 * `edgeLayoutsFromLayoutResult` on the diagram's axis. Every route reader below
 * it assumes edges leave on the right; for a top-to-bottom diagram they run in
 * the mirrored graph, with the offsets mirrored in and the corners mirrored out.
 */
function edgeLayoutsInDirection(
  graph: LayoutGraph,
  result: LayoutResult,
  options: ApplyLayoutResultOptions,
): Record<string, EdgeLayout> {
  const { direction, ...rest } = options;
  if (!isTopToBottom(direction)) return edgeLayoutsFromLayoutResult(graph, result, rest);

  const mirrored = edgeLayoutsFromLayoutResult(transposeGraph(graph), transposeResult(result), {
    ...rest,
    ...(rest.waypointOffset && { waypointOffset: transposePoint(rest.waypointOffset) }),
    ...(rest.positionOverrides && {
      positionOverrides: new Map(
        [...rest.positionOverrides].map(([id, point]) => [id, transposePoint(point)]),
      ),
    }),
  });
  return Object.fromEntries(
    Object.entries(mirrored).map(([id, layout]) => [
      id,
      layout.points ? { ...layout, points: layout.points.map(transposePoint) } : layout,
    ]),
  );
}
