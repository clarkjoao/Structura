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

/** The selected ids that are folders. */
export function selectedFolderIds(
  selectedIds: Iterable<string>,
  folders: Record<string, Folder>,
): string[] {
  return [...selectedIds].filter((id) => folders[id] !== undefined);
}

/**
 * Selected folders that move on their own: one whose ancestor is also selected goes
 * along with that ancestor, so it is left out.
 */
export function topLevelSelectedFolderIds(
  selectedIds: Iterable<string>,
  folders: Record<string, Folder>,
): string[] {
  const picked = new Set(selectedFolderIds(selectedIds, folders));
  return [...picked].filter((id) => {
    const seen = new Set<string>([id]);
    let cursor = folders[id]?.parentId;
    while (cursor && !seen.has(cursor)) {
      if (picked.has(cursor)) return false;
      seen.add(cursor);
      cursor = folders[cursor]?.parentId;
    }
    return true;
  });
}

/** Folders a move of `movingFolderIds` must not offer: each one and all its descendants. */
export function invalidMoveTargetIds(
  movingFolderIds: Iterable<string>,
  folders: Record<string, Folder>,
): Set<string> {
  const moving = new Set(movingFolderIds);
  const invalid = new Set<string>();
  for (const folder of Object.values(folders)) {
    const seen = new Set<string>();
    let cursor: string | null | undefined = folder.id;
    while (cursor && !seen.has(cursor)) {
      if (moving.has(cursor)) {
        invalid.add(folder.id);
        break;
      }
      seen.add(cursor);
      cursor = folders[cursor]?.parentId;
    }
  }
  return invalid;
}
