import type { Diagram, Folder } from "@/features/diagram";
import type { GlobalSearchHit } from "./dashboard.types";

export function buildBreadcrumbPath(
  folders: Record<string, Folder>,
  folderId: string | null,
): Folder[] {
  if (!folderId) return [];
  const path: Folder[] = [];
  let current: Folder | undefined = folders[folderId];
  while (current) {
    path.unshift(current);
    current = current.parentId ? folders[current.parentId] : undefined;
  }
  return path;
}

export interface WorkspaceSearchResult {
  /** Diagrams whose name, description or domain match, best matches first. */
  diagrams: Diagram[];
  /** Components whose name or description match, with the diagram they live in. */
  components: GlobalSearchHit[];
}

const MAX_COMPONENT_HITS = 50;
const MAX_DIAGRAM_HITS = 20;

/** A name that starts with the query ranks above one that merely contains it. */
function diagramRank(diagram: Diagram, q: string): number {
  const name = diagram.name.toLowerCase();
  if (name === q) return 0;
  if (name.startsWith(q)) return 1;
  if (name.includes(q)) return 2;
  return 3;
}

/** Null for an empty query (no search is active). Case-insensitive, over names and descriptions. */
export function searchWorkspace(
  diagrams: readonly Diagram[],
  query: string,
): WorkspaceSearchResult | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;

  const matchedDiagrams = diagrams
    .filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.description ?? "").toLowerCase().includes(q) ||
        (d.domain ?? "").toLowerCase().includes(q),
    )
    .sort((a, b) => diagramRank(a, q) - diagramRank(b, q) || a.name.localeCompare(b.name))
    .slice(0, MAX_DIAGRAM_HITS);

  const components = diagrams
    .flatMap((d) =>
      Object.values(d.snapshot.components).map((c) => ({
        ...c,
        diagramId: d.id,
        diagramName: d.name,
      })),
    )
    .filter(
      (c) => c.name.toLowerCase().includes(q) || (c.description ?? "").toLowerCase().includes(q),
    )
    .slice(0, MAX_COMPONENT_HITS);

  return { diagrams: matchedDiagrams, components };
}
