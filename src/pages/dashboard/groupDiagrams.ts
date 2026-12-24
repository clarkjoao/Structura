import type { Diagram } from "@/features/diagram";

export type GroupBy = "none" | "domain" | "level";

export const GROUP_BY_VALUES: readonly GroupBy[] = ["none", "domain", "level"];

export interface DiagramGroup {
  /** Stable across renders and reloads: it keys the persisted collapsed state. */
  key: string;
  /** The domain name or level id; null for the "no domain" bucket. */
  value: string | null;
  diagrams: Diagram[];
}

const LEVEL_ORDER = ["context", "container", "component", "deployment"];

function levelRank(value: string | null): number {
  const index = LEVEL_ORDER.indexOf(value ?? "");
  return index === -1 ? LEVEL_ORDER.length : index;
}

/**
 * Buckets diagrams without reordering them: inside a group the incoming (sorted)
 * order is kept. Domains come alphabetically with "no domain" last; levels follow
 * the C4 order. "none" returns no groups, so callers render the flat list.
 */
export function groupDiagrams(diagrams: readonly Diagram[], groupBy: GroupBy): DiagramGroup[] {
  if (groupBy === "none") return [];
  const buckets = new Map<string, DiagramGroup>();
  for (const diagram of diagrams) {
    const value = groupBy === "domain" ? diagram.domain?.trim() || null : diagram.level;
    const key = `${groupBy}:${value ?? ""}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.diagrams.push(diagram);
    else buckets.set(key, { key, value, diagrams: [diagram] });
  }
  return [...buckets.values()].sort((a, b) => {
    if (groupBy === "level") {
      return (
        levelRank(a.value) - levelRank(b.value) || (a.value ?? "").localeCompare(b.value ?? "")
      );
    }
    if (a.value === null) return b.value === null ? 0 : 1;
    if (b.value === null) return -1;
    return a.value.localeCompare(b.value);
  });
}
