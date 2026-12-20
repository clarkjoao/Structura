import type { TrashedDiagram } from "../store.types";

/** How long a deleted diagram stays restorable. */
export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
/** Upper bound on trashed diagrams; the oldest go first. */
export const TRASH_MAX_ENTRIES = 30;

/** Drops expired entries, then the oldest beyond the cap. Mutates `trash` (an Immer draft). */
export function pruneTrash(trash: Record<string, TrashedDiagram>, now: number): void {
  for (const [id, entry] of Object.entries(trash)) {
    if (now - entry.deletedAt > TRASH_RETENTION_MS) delete trash[id];
  }
  const entries = Object.entries(trash).sort((a, b) => b[1].deletedAt - a[1].deletedAt);
  for (const [id] of entries.slice(TRASH_MAX_ENTRIES)) delete trash[id];
}
