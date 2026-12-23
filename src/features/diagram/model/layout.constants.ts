export const PANEL_DEFAULT_W = 600;
export const PANEL_DEFAULT_H = 400;
export const SWIMLANE_DEFAULT_W = 800;
export const SWIMLANE_DEFAULT_H = 200;

export const PANEL_COLLAPSED_W = 200;
export const PANEL_COLLAPSED_H = 60;

export const NOTE_DEFAULT_W = 336;
export const NOTE_DEFAULT_H = 475;
export const NOTE_COLLAPSED_W = 200;
export const NOTE_COLLAPSED_H = 60;

export const DB_TABLE_COLLAPSED_W = 200;
export const DB_TABLE_COLLAPSED_H = 60;

/** A contract draws at a fixed width; its height follows its two field lists. */
export const CONTRACT_W = 240;
const CONTRACT_FIXED_H = 36 + 2 * 22 + 8;
const CONTRACT_ROW_H = 18;
const CONTRACT_EMPTY_ROW_H = 18;

/** The height a contract draws at: header, two section titles, and one row per field (or a hint). */
export function contractHeightFor(requestCount: number, responseCount: number): number {
  const rows =
    (requestCount > 0 ? requestCount * CONTRACT_ROW_H : CONTRACT_EMPTY_ROW_H) +
    (responseCount > 0 ? responseCount * CONTRACT_ROW_H : CONTRACT_EMPTY_ROW_H);
  return CONTRACT_FIXED_H + rows;
}

export const MIN_HANDLES = 1;
/**
 * Visual handle slots per node side (source-N / target-N dots on the card).
 *
 * This is **not** a cap on how many edges a node may have. Connections beyond
 * this count still exist; they share/clamp onto the available slots via
 * `buildEdgeHandleAssignments` / `handleOrder`. Raising the number only spreads
 * more distinct ports along the side for denser fans.
 *
 * 32, not 8: a side only renders as many slots as it has edges, so the cap is
 * only ever reached by a hub, and at 8 a hub's ninth edge onwards all shared the
 * last slot — drawn on top of each other into the node. ELK gives every edge
 * its own attachment point; this lets the canvas keep them.
 */
export const MAX_HANDLES = 32;

/**
 * Gap between neighbouring handle slots on a side, in flow pixels.
 *
 * Slots gather in a bundle at the middle of the side rather than spreading
 * over its whole height, the way Mermaid's diagrams read: edges leave a node
 * together and fan out in the gap, instead of leaving from points scattered
 * down a tall card. 8, not Mermaid's ~5: an edge here can be two pixels wide
 * with an arrowhead, and at 5 neighbours touched.
 *
 * ELK places its ports with the same gap (`elk.spacing.portPort` in
 * `layoutEngine.ts`), so a laid-out route starts exactly on its handle.
 */
export const HANDLE_PITCH = 8;

/**
 * Where slot `index` of `count` sits along a side `sideLength` long, from the
 * side's start: centred, `HANDLE_PITCH` apart, and squeezed to
 * `sideLength / (count + 1)` apart when that is tighter, so a crowded side
 * still keeps its slots off the corners. One slot sits in the middle.
 *
 * The one formula for a handle's position: `buildHandles` draws it (as CSS),
 * `renderedEdgePath.handleAnchor` measures with it, the export routes with it.
 *
 * @example
 * handleSlotOffset(0, 3, 120) // 52 — slots at 52, 60, 68
 */
export function handleSlotOffset(index: number, count: number, sideLength: number): number {
  if (count <= 1) return sideLength / 2;
  const pitch = Math.min(HANDLE_PITCH, sideLength / (count + 1));
  return sideLength / 2 + (index - (count - 1) / 2) * pitch;
}
export const NODE_DRAG_PADDING = 40;

/** A panel's header with only a title: `py-2.5` twice around one `text-sm` line. */
const PANEL_HEADER_H = 40;
/** One more `text-xs` line, the unselected (`line-clamp-1`) description. */
const PANEL_HEADER_DESCRIPTION_H = 16;
/** Air between the header and the children inside the panel. */
const PANEL_HEADER_GAP = 16;

/**
 * Space a panel reserves above its children: the header it draws, plus a gap.
 * The description counts as one line because that is how an unselected panel
 * renders it; the full text shows as an overlay while the panel is selected.
 */
export function panelTopInset(description?: string): number {
  const descriptionH = description?.trim() ? PANEL_HEADER_DESCRIPTION_H : 0;
  return PANEL_HEADER_H + descriptionH + PANEL_HEADER_GAP;
}
export const DEFAULT_NODE_W = 200;
export const DEFAULT_NODE_H = 80;

export const API_GROUP_HEADER_H = 68;
export const API_GROUP_ENDPOINT_H = 40;
export const API_GROUP_FOOTER_H = 40;
export const API_GROUP_FRAME_W = 300;

/**
 * The grid a catalog pattern is authored on: one cell per node. Wider than the
 * widest card (260) and taller than a card with its title, so two cells never
 * hold overlapping nodes.
 */
export const PATTERN_CELL_W = 300;
export const PATTERN_CELL_H = 160;
/** Room inside a pattern's boundary (a panel) around its cells; the top holds its title. */
export const PATTERN_FRAME_PAD_X = 30;
export const PATTERN_FRAME_PAD_TOP = 56;
export const PATTERN_FRAME_PAD_BOTTOM = 30;
/** What an existing node with no stored size is taken to cover when placing a fragment. */
export const UNSIZED_NODE_EXTENT_W = 260;
export const UNSIZED_NODE_EXTENT_H = 120;

/**
 * The size of a reference the auto-layout makes: a compact pill rather than
 * the card a user's own reference is. The auto-layout makes one for every far
 * connection, so each should weigh as little as it can on the canvas; the
 * layout is planned at this size and the store writes it.
 */
export const AUTO_REF_W = 160;
export const AUTO_REF_H = 40;
