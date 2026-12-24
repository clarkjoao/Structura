import { kvGetItem, kvSetItem } from "@/infrastructure/persistence/kvStorage";
import { GROUP_BY_VALUES, type GroupBy } from "@/pages/dashboard/groupDiagrams";

// UI preferences, kept in the same key-value store as the favorites rather than in
// the persisted workspace store, so they cost no schema migration.
const GROUP_BY_KEY = "structura:dashboardGroupBy";
const COLLAPSED_KEY = "structura:dashboardCollapsedGroups";

export function readGroupBy(): GroupBy {
  try {
    const raw = kvGetItem(GROUP_BY_KEY);
    return GROUP_BY_VALUES.find((value) => value === raw) ?? "none";
  } catch {
    return "none";
  }
}

export function writeGroupBy(groupBy: GroupBy): void {
  kvSetItem(GROUP_BY_KEY, groupBy);
}

export function readCollapsedGroups(): string[] {
  try {
    const raw = kvGetItem(COLLAPSED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((key): key is string => typeof key === "string"))];
  } catch {
    return [];
  }
}

export function writeCollapsedGroups(keys: readonly string[]): void {
  kvSetItem(COLLAPSED_KEY, JSON.stringify([...new Set(keys)]));
}
