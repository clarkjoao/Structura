/** What Cmd/Ctrl+A selects: everything, only the nodes, or only the edges. */
export type SelectAllScope = "all" | "nodes" | "edges";

/** A press this long after the previous one starts over at "all". */
export const SELECT_ALL_CYCLE_WINDOW_MS = 1500;

const ORDER: readonly SelectAllScope[] = ["all", "nodes", "edges"];

/**
 * The scope of the next select-all press. A first press, or one after the window, selects
 * everything; each press inside the window moves on: all → nodes → edges → all. A scope with
 * nothing to select, or that selects the same as "all" (no edges → "nodes" is "all"), is skipped.
 */
export function nextSelectAllScope(
  previous: SelectAllScope | null,
  elapsedMs: number,
  available: { hasNodes: boolean; hasEdges: boolean },
): SelectAllScope {
  if (previous === null || elapsedMs > SELECT_ALL_CYCLE_WINDOW_MS) return "all";
  const bothKinds = available.hasNodes && available.hasEdges;
  if (!bothKinds) return "all";
  const index = ORDER.indexOf(previous);
  return ORDER[(index + 1) % ORDER.length] ?? "all";
}
