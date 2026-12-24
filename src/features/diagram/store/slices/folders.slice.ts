import type { Folder } from "../../model/diagram.types";
import { generateId } from "../../utils/generate-id";
import type { AppState } from "../store.types";

export function foldersSlice(set: (fn: (state: AppState) => void) => void, _get: () => AppState) {
  return {
    // Demo seeds arrive on a fresh workspace during hydration (seedWorkspace.ts).
    folders: {} as Record<string, Folder>,

    addFolder: (name: string, parentId: string | null, domain?: string) => {
      const folder: Folder = {
        id: generateId("folder"),
        name,
        parentId,
        domain: domain || undefined,
      };

      set((state) => {
        state.folders[folder.id] = folder;
      });

      return folder;
    },

    renameFolder: (id: string, name: string) => {
      set((state) => {
        const folder = state.folders[id];
        if (!folder) return;

        folder.name = name;
      });
    },

    deleteFolder: (id: string) => {
      set((state) => {
        const hasChildren = Object.values(state.folders).some((f) => f.parentId === id);

        const hasDiagrams = Object.values(state.diagrams).some((d) => d.folderId === id);

        if (hasChildren || hasDiagrams) return;

        delete state.folders[id];
      });
    },

    /**
     * Re-parents a folder. Refused (no-op) when the folder or the destination is
     * missing, or when the destination is the folder itself or one of its descendants
     * (that would detach the subtree into a cycle).
     */
    moveFolder: (folderId: string, parentId: string | null) => {
      set((state) => {
        const folder = state.folders[folderId];
        if (!folder) return;
        if (parentId !== null) {
          if (state.folders[parentId] === undefined) return;
          // Walk up from the destination; meeting the moved folder means a cycle.
          const seen = new Set<string>();
          let cursor: string | null | undefined = parentId;
          while (cursor && !seen.has(cursor)) {
            if (cursor === folderId) return;
            seen.add(cursor);
            cursor = state.folders[cursor]?.parentId;
          }
        }
        folder.parentId = parentId;
      });
    },

    moveDiagram: (diagramId: string, folderId: string | null) => {
      set((state) => {
        const diagram = state.diagrams[diagramId];
        if (!diagram) return;

        // A missing folder would hide the diagram from every list (exact folderId
        // match). Land at the root instead — same rule as import orphan reparent.
        if (folderId !== null && state.folders[folderId] === undefined) {
          diagram.folderId = undefined;
          return;
        }

        diagram.folderId = folderId ?? undefined;
      });
    },
  };
}
