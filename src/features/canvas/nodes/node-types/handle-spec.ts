import { MAX_HANDLES } from "@/features/diagram/model/layout.constants";
import { crossAxisSides } from "@/features/diagram/model/connection-sides";
import type { DiagramDirection } from "@/features/diagram/model/diagram.types";

/**
 * What a node type renders on its two sides — declared, not inferred.
 *
 * A leaf module on purpose. `connectionDerivations` needs to read these specs
 * to pick a slot, and three node components need `singleIncomingTargetHandleId`
 * to render their handle; keeping both here is what stops
 * `connectionDerivations -> registry -> descriptor -> NoteNode ->
 * connectionDerivations` from closing into an import cycle.
 *
 * Sides are still fixed by the diagram's reading direction — input and output
 * whatever the node's position (see the module comment in
 * `edges/connectionDerivations.ts`). A spec says how many slots a side has,
 * never which side an edge uses.
 */
export interface NodeHandleSpec {
  /**
   * Target slots. A number `n` means `target-0 .. target-(n-1)`; `"shared"`
   * means one handle for every incoming edge, whose id is
   * `singleIncomingTargetHandleId(nodeId)`.
   */
  incoming: "shared" | number;
  /**
   * Source slots: `source-0 .. source-(n-1)`. **Zero means the type is not a
   * source** — it renders no outgoing handle because nothing should leave it.
   */
  outgoing: number;
  /**
   * Also renders the cross axis — an input on top and an output at the bottom
   * in a left-to-right diagram, on the left and right in a top-to-bottom one —
   * the flowchart shapes, where a decision's "no" leaves sideways from the
   * reading flow. The side is chosen by the edge (`Connection.sourceSide` /
   * `targetSide`, written when the user draws from or to one of these handles),
   * never derived from where the nodes sit. The name predates ADR-0013.
   */
  verticalSides?: boolean;
}

/**
 * The cross-axis input of a node with `verticalSides`: on top in a
 * left-to-right diagram, on the left in a top-to-bottom one (ADR-0013). The id
 * kept its original name; it means "the cross-axis input", wherever it sits.
 */
export const TOP_TARGET_HANDLE_ID = "target-top";
/** The cross-axis output: at the bottom (LR) or on the right (TB). */
export const BOTTOM_SOURCE_HANDLE_ID = "source-bottom";
/**
 * The cross axis taken back (ADR-0013 amendment): an output on the cross input's side — on top
 * (LR), on the left (TB) — for an edge that goes up or back across the lanes.
 */
export const TOP_SOURCE_HANDLE_ID = "source-top";
/** The cross axis taken back: an input on the cross output's side — at the bottom (LR), on the right (TB). */
export const BOTTOM_TARGET_HANDLE_ID = "target-bottom";

/** The sides a connection asks for, as stored — absolute sides. Absent means the main axis. */
export interface ConnectionSides {
  sourceSide?: "bottom" | "right" | "top" | "left";
  targetSide?: "top" | "left" | "bottom" | "right";
}

/** The real sides the cross-axis handles sit on, by reading direction: forward, and back. */
export { crossAxisSides } from "@/features/diagram/model/connection-sides";

/** Which way an end uses the cross axis: forward, back, or not at all (the main axis). */
export type CrossWay = "forward" | "back" | null;

/** The way a stored `sourceSide` uses the cross axis in this direction. */
export function sourceCrossWay(
  side: ConnectionSides["sourceSide"],
  direction: DiagramDirection = "LR",
): CrossWay {
  const cross = crossAxisSides(direction);
  return side === cross.sourceSide ? "forward" : side === cross.backSourceSide ? "back" : null;
}

/** The way a stored `targetSide` uses the cross axis in this direction. */
export function targetCrossWay(
  side: ConnectionSides["targetSide"],
  direction: DiagramDirection = "LR",
): CrossWay {
  const cross = crossAxisSides(direction);
  return side === cross.targetSide ? "forward" : side === cross.backTargetSide ? "back" : null;
}

/**
 * The sides a connection drawn between two handles asks for: the real side of
 * a cross-axis handle in this diagram's direction. Only the keys that differ
 * from the main axis are present, so a plain edge stores nothing new.
 */
export function sidesFromHandles(
  sourceHandle: string | null | undefined,
  targetHandle: string | null | undefined,
  direction: DiagramDirection = "LR",
): ConnectionSides {
  const cross = crossAxisSides(direction);
  return {
    ...(sourceHandle === BOTTOM_SOURCE_HANDLE_ID ? { sourceSide: cross.sourceSide } : {}),
    ...(sourceHandle === TOP_SOURCE_HANDLE_ID ? { sourceSide: cross.backSourceSide } : {}),
    ...(targetHandle === TOP_TARGET_HANDLE_ID ? { targetSide: cross.targetSide } : {}),
    ...(targetHandle === BOTTOM_TARGET_HANDLE_ID ? { targetSide: cross.backTargetSide } : {}),
  };
}

/**
 * The id of the one incoming handle on a type that takes every edge on a single
 * anchor. Node-scoped rather than `target-0` because these types render one
 * handle whatever the edge count, and a slot-shaped id would read as the first
 * of several.
 */
export function singleIncomingTargetHandleId(nodeId: string): string {
  return `in-${nodeId}`;
}

/** A node that takes no edge at all: decorations such as free text. */
export const NO_HANDLES: NodeHandleSpec = { incoming: 0, outgoing: 0 };

/** A node that spreads its edges over the full set of slots. */
export const SPREAD_HANDLES: NodeHandleSpec = {
  incoming: MAX_HANDLES,
  outgoing: MAX_HANDLES,
};

/**
 * Takes edges, never emits one: `note`, `json-viewer` and `db-table`.
 *
 * These are things a diagram points *at* — an annotation, a payload, a table —
 * and the arrow runs from the thing being described to them, never back out.
 * So there is one incoming anchor, shared by every edge that arrives, and no
 * outgoing handle at all. That is the design, not a gap: an earlier pass here
 * read the missing handle as an omission and added one, which is what this
 * comment exists to stop happening again.
 *
 * One anchor rather than slots down the border because their body is content
 * the reader scans, and spread anchors would sit beside arbitrary rows of it.
 */
export const SINGLE_INCOMING_HANDLES: NodeHandleSpec = {
  incoming: "shared",
  outgoing: 0,
};

/**
 * One slot per side: `external-element`, `svg` and `endpoint`. They are drawn
 * as a single small row or tile, with no height to spread anchors over.
 */
export const SINGLE_PAIR_HANDLES: NodeHandleSpec = {
  incoming: 1,
  outgoing: 1,
};

/**
 * One slot in the middle of each side, on the shape's own outline: the
 * flowchart shapes. Left and right take every plain edge (in and out); top and
 * bottom take the edges drawn to or from them.
 */
export const FLOW_SHAPE_HANDLES: NodeHandleSpec = {
  incoming: 1,
  outgoing: 1,
  verticalSides: true,
};

/** Slots actually available on a side, for a spec and a wanted count. */
export function slotCountFor(side: "shared" | number, wanted: number): number {
  if (side === "shared") return 1;
  return Math.min(side, Math.max(1, wanted));
}
