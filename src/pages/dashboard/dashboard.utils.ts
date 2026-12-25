import type { Folder } from "@/features/diagram";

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

/** The selected ids that are diagrams: a selection can also hold folders. */
export function selectedDiagramIds(
  selectedIds: Iterable<string>,
  diagramIds: ReadonlySet<string>,
): string[] {
  return [...selectedIds].filter((id) => diagramIds.has(id));
}
