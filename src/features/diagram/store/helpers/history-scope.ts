import type { Diagram } from "../../model/diagram.types";

type Stamped = Record<string, Pick<Diagram, "updatedAt"> | undefined>;

/**
 * The undo and redo entries still valid after diagrams are replaced from the folder: those of a
 * diagram that came back unchanged (same `updatedAt`). Replacing diagrams creates fresh objects,
 * but only the ones that changed on disk make an old checkpoint stale.
 *
 * An entry that carries service-registry entries (`services`) is dropped too: undoing it would put
 * back registry values older than the ones the folder just supplied.
 */
export function keepHistoryForUnchangedDiagrams<T extends { diagramId: string; services?: object }>(
  entries: readonly T[],
  before: Stamped,
  after: Stamped,
): T[] {
  return entries.filter((entry) => {
    if (entry.services) return false;
    const was = before[entry.diagramId];
    const now = after[entry.diagramId];
    return was !== undefined && now !== undefined && was.updatedAt === now.updatedAt;
  });
}

/** `wanted` when it names a diagram that exists, else the first one, else none. */
export function resolveActiveDiagramId(
  diagrams: Record<string, unknown>,
  wanted: string | null | undefined,
): string | null {
  if (wanted && diagrams[wanted]) return wanted;
  return Object.keys(diagrams)[0] ?? null;
}
