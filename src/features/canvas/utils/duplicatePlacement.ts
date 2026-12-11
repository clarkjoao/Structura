/** A rectangle in canvas coordinates. */
export interface PlacementRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Space left between a duplicated group and the original. */
export const DUPLICATE_GAP = 40;
/** How many times the copy is moved on when the spot is taken before it settles. */
export const DUPLICATE_MAX_STEPS = 50;

export interface PlanDuplicatePositionInput {
  /** The bounding box of what is being duplicated. */
  bounds: PlacementRect;
  /** Every other top-level node: what the copy must not land on. */
  occupied: readonly PlacementRect[];
  /** The diagram's reading axis: `"TB"` reads downward, anything else reads to the right. */
  direction: "TB" | undefined;
  gap?: number;
}

/** Strict overlap: rectangles that only touch do not overlap. */
function overlaps(a: PlacementRect, b: PlacementRect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/**
 * Where the copy of a duplicated group goes: the top-left of its bounding box.
 *
 * It starts beside the original on the diagram's reading axis (right, or below when the diagram
 * reads top to bottom) and moves on along that axis by its own size plus the gap while it would
 * land on another node. After `DUPLICATE_MAX_STEPS` moves it settles on the last spot tried.
 */
export function planDuplicatePosition({
  bounds,
  occupied,
  direction,
  gap = DUPLICATE_GAP,
}: PlanDuplicatePositionInput): { x: number; y: number } {
  const vertical = direction === "TB";
  const step = (vertical ? bounds.height : bounds.width) + gap;
  let x = vertical ? bounds.x : bounds.x + step;
  let y = vertical ? bounds.y + step : bounds.y;

  for (let tries = 0; tries < DUPLICATE_MAX_STEPS; tries++) {
    const candidate = { x, y, width: bounds.width, height: bounds.height };
    if (!occupied.some((rect) => overlaps(candidate, rect))) break;
    if (vertical) y += step;
    else x += step;
  }
  return { x, y };
}
