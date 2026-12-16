import type { CrossWay } from "@/features/canvas/nodes/node-types/handle-spec";
/**
 * Edge routing for draw.io export.
 *
 * This module re-creates the routing that React Flow computes at render time,
 * so the export matches the canvas visually.
 *
 * Key insight: React Flow does NOT expose its internal routing to external code.
 * The path functions (`getSmoothStepPath`, `getStepPolylinePoints`) live in
 * `@xyflow/system` but are not exported from `@xyflow/react`. We port the
 * relevant pure logic here, feeding it the same inputs React Flow would use:
 *
 *   - Node positions (from `nodeLayouts`, already relative-to-parent)
 *   - Slot assignments (from `buildHandleSlots`, matching canvas logic)
 *   - Source/target side (inferred from relative geometry)
 *
 * This gives us the exact polyline the canvas renders, with the correct handle
 * slot offsets, without needing to intercept React Flow internals.
 */

import type { Component } from "@/features/diagram";
import type { EdgeLayout, NodeLayout } from "@/features/diagram";
import { isApiGroupComponent, isPanelComponent } from "@/features/diagram/model";
import type { HandlePosition } from "@/features/canvas/edges/geometry/paths";
import type { DiagramDirection } from "@/features/diagram/model/diagram.types";
import { handleSides } from "@/features/canvas/nodes/node-types/handle-sides";
import { getStepPolylinePoints } from "@/features/canvas/edges/geometry/paths";
import { handleSlotOffset } from "@/features/diagram/model/layout.constants";

// ─── Handle position resolution ─────────────────────────────────────────────────

/** Slot-based handle distribution: how many handles per side, and which slot this edge occupies. */
export interface HandleSlots {
  sourceSlot: number;
  targetSlot: number;
  sourceCount: number;
  targetCount: number;
}

// ─── Source/target side inference ───────────────────────────────────────────────

export interface InferredSides {
  sourcePosition: HandlePosition;
  targetPosition: HandlePosition;
  exitX: number;
  exitY: number;
  entryX: number;
  entryY: number;
}

/**
 * The sides an edge attaches to — fixed, exactly as the canvas draws them.
 *
 * A left-to-right diagram — the default — reads with left as input only and
 * right as output only, on every node, whatever its position: an edge leaves
 * its source on the right and arrives at its target on the left, always. A
 * top-to-bottom one turns the axis (`edgeSides`). See the module comment in
 * `features/canvas/edges/connectionDerivations.ts` for the full rule.
 *
 * This used to be inferred from the relative geometry of the two nodes —
 * mirroring to left/right when the target sat further left, and switching to
 * top/bottom for a mostly-vertical run. That contradicted the canvas, which
 * renders `target-N` on the left and `source-N` on the right and nowhere else,
 * so a back-edge came out of the export attached to the opposite sides from the
 * ones on screen. The export's job is to reproduce the canvas, not to re-derive
 * a routing of its own.
 */
export const FIXED_EDGE_SIDES: Readonly<InferredSides> = Object.freeze({
  sourcePosition: "right",
  targetPosition: "left",
  exitX: 1,
  exitY: 0.5,
  entryX: 0,
  entryY: 0.5,
});

/**
 * Each side as an attachment: the handle position and the draw.io anchor for
 * an exit or an entry there (the middle of the side; slot offsets are applied
 * later, along the side).
 */
const SIDE_ANCHOR: Record<HandlePosition, { x: number; y: number }> = {
  right: { x: 1, y: 0.5 },
  left: { x: 0, y: 0.5 },
  bottom: { x: 0.5, y: 1 },
  top: { x: 0.5, y: 0 },
};

/**
 * The sides for one edge, as the canvas draws them in the diagram's reading
 * direction (ADR-0013): out of the main output and into the main input — right
 * and left, or bottom and top — except where the edge itself asked for a
 * flowchart shape's cross axis (and the shape honours it — the caller decides
 * that from the handle spec, exactly as the canvas's
 * `buildEdgeHandleAssignments` does).
 */
export function edgeSides(
  direction: DiagramDirection,
  leaves: CrossWay,
  enters: CrossWay,
): Readonly<InferredSides> {
  if (direction !== "TB" && !leaves && !enters) return FIXED_EDGE_SIDES;
  const sides = handleSides(direction);
  const source = (
    leaves === "forward"
      ? sides.crossOutput
      : leaves === "back"
        ? sides.crossBackOutput
        : sides.output
  ) as HandlePosition;
  const target = (
    enters === "forward" ? sides.crossInput : enters === "back" ? sides.crossBackInput : sides.input
  ) as HandlePosition;
  return {
    sourcePosition: source,
    targetPosition: target,
    exitX: SIDE_ANCHOR[source].x,
    exitY: SIDE_ANCHOR[source].y,
    entryX: SIDE_ANCHOR[target].x,
    entryY: SIDE_ANCHOR[target].y,
  };
}

// ─── Default waypoints (matching React Flow's smoothstep/step routing) ──────────

const SMOOTHSTEP_OFFSET = 20; // px gap from node edge before reconnecting

/**
 * Compute the default orthogonal waypoints that React Flow would trace for a
 * smoothstep/step edge between sourceAbs and targetAbs.
 *
 * This is a direct port of `getStepPolylinePoints` from the canvas geometry,
 * which is itself a clean-room implementation of @xyflow/system's internal logic.
 * The result matches exactly what the canvas renders for smoothstep/step edges
 * with no manually-edited waypoints.
 */
export function computeDefaultWaypoints(
  sourceAbs: { x: number; y: number; position: HandlePosition },
  targetAbs: { x: number; y: number; position: HandlePosition },
): { x: number; y: number }[] {
  const polyline = getStepPolylinePoints({
    source: { x: sourceAbs.x, y: sourceAbs.y },
    sourcePosition: sourceAbs.position,
    target: { x: targetAbs.x, y: targetAbs.y },
    targetPosition: targetAbs.position,
    offset: SMOOTHSTEP_OFFSET,
  });

  // polyline = [source, gappedSource?, ...intermediatePoints, gappedTarget?, target]
  // Return only the intermediate knots (exclude the source and target endpoints)
  return polyline.slice(1, -1);
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Build obstacle-aware waypoints for edges between sibling nodes inside the
 * same container, using the ABSOLUTE handle positions (with slot offsets applied).
 *
 * This replaces the previous `buildContainerWaypoints` which used relative coords
 * and ignored slot offsets — causing multiple edges on the same handle to collapse
 * onto the same point in the export.
 *
 * IMPORTANT: Only generates waypoints when the direct orthogonal path between
 * source and target is BLOCKED by an occupied sibling. If the direct path is
 * clear, returns undefined and lets draw.io compute its own orthogonal route.
 */
export function buildContainerWaypointsV2(
  sourceId: string,
  targetId: string,
  sourceAbs: { x: number; y: number },
  targetAbs: { x: number; y: number },
  components: Record<string, Component>,
  layoutMap: Record<string, NodeLayout>,
): { x: number; y: number }[] | undefined {
  const srcComp = components[sourceId];
  const tgtComp = components[targetId];
  if (!srcComp || !tgtComp) return undefined;

  // Find nearest common container ancestor
  const srcAncestors = new Set<string>();
  let p = srcComp.parentId;
  while (p) {
    srcAncestors.add(p);
    p = components[p]?.parentId;
  }

  let containerId: string | null = null;
  p = tgtComp.parentId;
  while (p) {
    if (
      srcAncestors.has(p) &&
      components[p] &&
      (isPanelComponent(components[p]!) || isApiGroupComponent(components[p]!))
    ) {
      containerId = p;
      break;
    }
    p = components[p]?.parentId;
  }

  if (!containerId) return undefined;

  const containerLayout = layoutMap[containerId];
  if (!containerLayout) return undefined;

  // Helper: compute absolute position for any node by accumulating parent chain
  function toAbs(
    nodeId: string,
  ): { x: number; y: number; width: number; height: number } | undefined {
    const l = layoutMap[nodeId];
    const c = components[nodeId];
    if (!l || !c) return undefined;
    let absX = l.x,
      absY = l.y;
    let parentId = c.parentId;
    while (parentId) {
      const pl = layoutMap[parentId];
      if (!pl) break;
      absX += pl.x;
      absY += pl.y;
      parentId = components[parentId]?.parentId ?? null;
    }
    return { x: absX, y: absY, width: l.width ?? 200, height: l.height ?? 120 };
  }

  // Container bounds (absolute)
  const containerAbs = toAbs(containerId);
  if (!containerAbs) return undefined;
  const cLeft = containerAbs.x;
  const cTop = containerAbs.y;
  const cRight = containerAbs.x + containerAbs.width;
  const cBottom = containerAbs.y + containerAbs.height;

  const MARGIN = 5;

  // Collect occupied boxes in ABSOLUTE coordinates
  const occupiedBoxes: Box[] = [];
  for (const [id, comp] of Object.entries(components)) {
    if (id === sourceId || id === targetId || id === containerId) continue;
    if (comp.parentId !== containerId) continue;
    const abs = toAbs(id);
    if (!abs) continue;
    occupiedBoxes.push({ x: abs.x, y: abs.y, w: abs.width, h: abs.height });
  }

  // If no siblings besides source/target, no obstacle to route around
  if (occupiedBoxes.length === 0) return undefined;

  // Check if the direct orthogonal path is BLOCKED.
  // When source is to the right of target (going left), check obstacles between them.
  // When source is to the left of target (going right), check obstacles between them.
  // Obstacles BEHIND the source relative to travel direction don't block.
  const hBlocked = occupiedBoxes.some((box) => {
    // Obstacle must overlap the horizontal band at sourceAbs.y
    if (box.y > sourceAbs.y || sourceAbs.y > box.y + box.h) return false;
    // Obstacle must be BETWEEN source and target on the x-axis (not behind source)
    const betweenSrcAndTgt =
      targetAbs.x > sourceAbs.x
        ? box.x > sourceAbs.x && box.x < targetAbs.x // going right: between source and target
        : box.x < sourceAbs.x && box.x > targetAbs.x; // going left: between source and target
    return betweenSrcAndTgt;
  });

  if (!hBlocked) return undefined;

  // Compute bounding box of all occupied boxes (absolute)
  let occMinX = Infinity,
    occMinY = Infinity,
    occMaxX = -Infinity,
    occMaxY = -Infinity;
  for (const box of occupiedBoxes) {
    occMinX = Math.min(occMinX, box.x);
    occMinY = Math.min(occMinY, box.y);
    occMaxX = Math.max(occMaxX, box.x + box.w);
    occMaxY = Math.max(occMaxY, box.y + box.h);
  }

  const isRightward = targetAbs.x > sourceAbs.x;

  if (isRightward) {
    // Route below the obstacles, clamped to container bounds
    const viaY = Math.min(occMaxY + MARGIN, cBottom - MARGIN);
    const viaX = Math.min(occMaxX + MARGIN, cRight - MARGIN);
    return [
      { x: sourceAbs.x, y: sourceAbs.y },
      { x: viaX, y: sourceAbs.y },
      { x: viaX, y: viaY },
      { x: targetAbs.x, y: viaY },
      { x: targetAbs.x, y: targetAbs.y },
    ];
  }

  // Route leftward: go above the obstacles, clamped to container bounds
  const viaX = Math.max(occMinX - MARGIN, cLeft + MARGIN);
  const viaY = Math.max(occMinY - MARGIN, cTop + MARGIN);
  return [
    { x: sourceAbs.x, y: sourceAbs.y },
    { x: viaX, y: sourceAbs.y },
    { x: viaX, y: viaY },
    { x: targetAbs.x, y: viaY },
    { x: targetAbs.x, y: targetAbs.y },
  ];
}

// ─── Complete routing resolution ────────────────────────────────────────────────

export interface EdgeRoutingResult {
  sourceAbs: { x: number; y: number; position: HandlePosition };
  targetAbs: { x: number; y: number; position: HandlePosition };
  sides: InferredSides;
  waypoints: { x: number; y: number }[] | undefined;
}

/**
 * Resolve the absolute handle position for one endpoint.
 * Accumulates parent chain for children, then applies slot offset.
 * `isSource` determines which slot index/count to use.
 */
function resolveAbs(
  layout: NodeLayout,
  comp: Component,
  handlePosition: HandlePosition,
  slot: HandleSlots | undefined,
  isSource: boolean,
  layoutMap: Record<string, NodeLayout>,
  components: Record<string, Component>,
): { x: number; y: number; position: HandlePosition } {
  // Accumulate parent chain for absolute position
  let absX = layout.x;
  let absY = layout.y;
  let parentId: string | null = comp.parentId;
  while (parentId) {
    const pl = layoutMap[parentId];
    if (!pl) break;
    absX += pl.x;
    absY += pl.y;
    parentId = components[parentId]?.parentId ?? null;
  }

  const w = layout.width ?? 200;
  const h = layout.height ?? 120;

  const slotCount = isSource ? (slot?.sourceCount ?? 1) : (slot?.targetCount ?? 1);
  const slotIndex = isSource ? (slot?.sourceSlot ?? 0) : (slot?.targetSlot ?? 0);
  const along = (sideLength: number) => handleSlotOffset(slotIndex, slotCount, sideLength);

  let handleX: number, handleY: number;
  if (handlePosition === "right") {
    handleX = absX + w;
    handleY = absY + along(h);
  } else if (handlePosition === "left") {
    handleX = absX;
    handleY = absY + along(h);
  } else if (handlePosition === "bottom") {
    handleX = absX + along(w);
    handleY = absY + h;
  } else {
    handleX = absX + along(w);
    handleY = absY;
  }

  return { x: handleX, y: handleY, position: handlePosition };
}

/**
 * Resolve the complete routing for an edge: handle positions, sides, and waypoints.
 *
 * Priority:
 * 1. Manual waypoints from edgeLayout.points (user edits) — always win
 * 2. Container obstacle-aware waypoints (V2, with absolute coords + slot offsets)
 * 3. Default smoothstep waypoints (matching React Flow's built-in routing)
 *
 * This is the single entry point for the export service to get edge routing.
 */
export function resolveEdgeRouting(
  sourceId: string,
  targetId: string,
  layoutMap: Record<string, NodeLayout>,
  components: Record<string, Component>,
  edgeLayout: EdgeLayout | undefined,
  slot: HandleSlots | undefined,
  sides: Readonly<InferredSides> = FIXED_EDGE_SIDES,
): EdgeRoutingResult {
  // 1. User-authored waypoints always win
  const userWaypoints =
    edgeLayout?.points && edgeLayout.points.length > 0
      ? edgeLayout.points.map((p) => ({ x: p.x, y: p.y }))
      : undefined;

  // 2. Sides are fixed by the reading direction, never derived from geometry —
  // `sides` only differs when the edge itself chose a flowchart shape's
  // vertical handle.

  const srcLayout = layoutMap[sourceId];
  const tgtLayout = layoutMap[targetId];
  const srcComp = components[sourceId];
  const tgtComp = components[targetId];

  // 3. Resolve absolute handle positions with slot offsets
  const sourceAbs: { x: number; y: number; position: HandlePosition } =
    srcLayout && srcComp
      ? resolveAbs(srcLayout, srcComp, sides.sourcePosition, slot, true, layoutMap, components)
      : { x: 0, y: 0, position: "right" };

  const targetAbs: { x: number; y: number; position: HandlePosition } =
    tgtLayout && tgtComp
      ? resolveAbs(tgtLayout, tgtComp, sides.targetPosition, slot, false, layoutMap, components)
      : { x: 0, y: 0, position: "left" };

  // 4. User waypoints override everything else
  if (userWaypoints) {
    return { sourceAbs, targetAbs, sides, waypoints: userWaypoints };
  }

  // 5. Try container obstacle-aware routing (only returns waypoints if blocked)
  const containerWaypoints = buildContainerWaypointsV2(
    sourceId,
    targetId,
    sourceAbs,
    targetAbs,
    components,
    layoutMap,
  );

  if (containerWaypoints) {
    return { sourceAbs, targetAbs, sides, waypoints: containerWaypoints };
  }

  // 6. Direct path: no waypoints — draw.io computes orthogonal route from
  // the anchor positions (exitX/Y, entryX/Y) we've set in `sides`.
  return { sourceAbs, targetAbs, sides, waypoints: undefined };
}
