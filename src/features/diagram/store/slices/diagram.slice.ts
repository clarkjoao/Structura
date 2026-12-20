import { AppState, type TrashedDiagram } from "../store.types";
import { Diagram, DiagramDirection, Level, type LegendOverride } from "../../model/diagram.types";

/** A change to one legend entry: a blank `label` clears the name, `hidden: false` shows it again. */
export interface LegendOverridePatch {
  label?: string;
  hidden?: boolean;
}
import { generateId } from "../../utils/generate-id";
import { touchDiagram } from "../helpers/get-active-diagram";
import { reparentOrphanDiagram } from "../helpers/reparent-orphan-diagram";
import { toast } from "sonner";
import { sanitizeKindFields } from "../../model/diagram-kind";
import { evictCanvasSnapshot } from "../../utils/snapshot-cache";
import { pruneTrash } from "../helpers/trash";

export const diagramsSlice = (
  set: (fn: (state: AppState) => void) => void,
  get: () => AppState,
) => ({
  // Demo seeds arrive on a fresh workspace during hydration (seedWorkspace.ts).
  diagrams: {} as Record<string, Diagram>,
  activeDiagramId: null as string | null,
  trash: {} as Record<string, TrashedDiagram>,

  addDiagram: (
    name: string,
    level: Level,
    domain?: string,
    folderId?: string | null,
    description?: string,
    /** The diagram kind (ADR-0014; a malformed id leaves it freehand) and starting direction. */
    options?: { kind?: string; direction?: DiagramDirection },
  ) => {
    const now = Date.now();
    const kindFields = sanitizeKindFields({ kind: options?.kind });
    const diagram: Diagram = {
      id: generateId("d"),
      name,
      level,
      domain: domain || undefined,
      description: description || undefined,
      createdAt: now,
      updatedAt: now,
      snapshot: { components: {}, connections: {}, flows: {}, iconLibrary: {} },
      nodeLayouts: {},
      edgeLayouts: {},
      viewport: { x: 0, y: 0, zoom: 1 },
      folderId: folderId ?? undefined,
      // Left to right is the default, and is stored as no direction (ADR-0013).
      ...(options?.direction === "TB" && { direction: "TB" as const }),
      ...kindFields,
    };
    set((state) => {
      state.diagrams[diagram.id] = diagram;
    });

    return diagram;
  },

  addImportedDiagram: (diagramInput: Diagram) => {
    let importedDiagram: Diagram = {
      ...structuredClone(diagramInput),
    };

    set((state) => {
      // The file carries the `folderId` of the workspace it came from; a folder this
      // workspace does not have would leave the diagram invisible (see the helper).
      importedDiagram = reparentOrphanDiagram(importedDiagram, state.folders);
      state.diagrams[importedDiagram.id] = importedDiagram;
    });

    return importedDiagram;
  },

  importDiagram: (diagramInput: Diagram) => {
    const now = Date.now();
    let importedDiagram: Diagram = {
      ...structuredClone(diagramInput),
      id: generateId("d"),
      createdAt: now,
      updatedAt: now,
    };

    set((state) => {
      // The file carries the `folderId` of the workspace it came from; a folder this
      // workspace does not have would leave the diagram invisible (see the helper).
      importedDiagram = reparentOrphanDiagram(importedDiagram, state.folders);
      state.diagrams[importedDiagram.id] = importedDiagram;
    });

    return importedDiagram;
  },

  duplicateDiagram: (sourceId: string, name: string) => {
    const source = get().diagrams[sourceId];
    if (!source) return null;
    const newId = generateId("d");
    const now = Date.now();
    const diagram: Diagram = {
      ...structuredClone(source),
      id: newId,
      name: name.trim() || source.name,
      createdAt: now,
      updatedAt: now,
    };
    set((state) => {
      state.diagrams[newId] = diagram;
    });
    return diagram;
  },

  openDiagram: (id: string) => {
    set((state) => {
      state.activeDiagramId = id;
      // Undo/redo history is scoped to the current editing session and should not
      // survive diagram switches to avoid cross-diagram contamination.
      state.past = [];
      state.future = [];
    });
  },

  updateDiagram: (id: string, patch: { name?: string; domain?: string; level?: Level }) => {
    set((s) => {
      const d = s.diagrams[id];
      if (!d) return;
      if (patch.name !== undefined) d.name = patch.name.trim() || d.name;
      if (patch.domain !== undefined) d.domain = patch.domain;
      if (patch.level !== undefined) d.level = patch.level;
      touchDiagram(d);
    });
  },

  updateDiagramDescription: (diagramId: string, description: string) => {
    set((state) => {
      const diagram = state.diagrams[diagramId];
      if (!diagram) return;
      diagram.description = description;
      touchDiagram(diagram);
    });
  },

  /** Turns the text layer on or off. Not written when off, so an untouched diagram hashes as before. */
  setTextsVisible: (diagramId: string, visible: boolean) => {
    set((s) => {
      const diagram = s.diagrams[diagramId];
      if (!diagram || (diagram.textsVisible ?? false) === visible) return;
      if (visible) diagram.textsVisible = true;
      else delete diagram.textsVisible;
      touchDiagram(diagram);
    });
  },

  /**
   * When the generated legend is shown: `true` always, `false` never, `undefined` automatic. The
   * automatic default is not written, so an untouched diagram hashes as before.
   */
  setShowLegend: (diagramId: string, value: boolean | undefined) => {
    set((s) => {
      const diagram = s.diagrams[diagramId];
      if (!diagram || diagram.showLegend === value) return;
      if (value === undefined) delete diagram.showLegend;
      else diagram.showLegend = value;
      touchDiagram(diagram);
    });
  },

  /**
   * Renames or hides one legend entry, by edge signature. A blank label and `hidden: false` clear
   * their half; an override left with neither is dropped, and so is an empty map.
   */
  setLegendOverride: (diagramId: string, key: string, patch: LegendOverridePatch) => {
    set((s) => {
      const diagram = s.diagrams[diagramId];
      if (!diagram) return;
      const current = diagram.legendOverrides?.[key] ?? {};
      const next: LegendOverride = { ...current };
      if (patch.label !== undefined) {
        const label = patch.label.trim();
        if (label) next.label = label;
        else delete next.label;
      }
      if (patch.hidden !== undefined) {
        if (patch.hidden) next.hidden = true;
        else delete next.hidden;
      }
      if (next.label === current.label && next.hidden === current.hidden) return;
      const overrides = { ...(diagram.legendOverrides ?? {}) };
      if (next.label === undefined && next.hidden === undefined) delete overrides[key];
      else overrides[key] = next;
      if (Object.keys(overrides).length === 0) delete diagram.legendOverrides;
      else diagram.legendOverrides = overrides;
      touchDiagram(diagram);
    });
  },

  deleteDiagram: (id: string, options?: { permanent?: boolean }) => {
    set((s) => {
      const wasActive = s.activeDiagramId === id;
      const removed = s.diagrams[id];
      if (removed && !options?.permanent) {
        s.trash[id] = { diagram: removed, deletedAt: Date.now() };
        pruneTrash(s.trash, Date.now());
      }
      delete s.diagrams[id];
      s.past = s.past.filter((entry) => entry.diagramId !== id);
      s.future = s.future.filter((entry) => entry.diagramId !== id);

      if (wasActive) {
        const remainingIds = Object.keys(s.diagrams);
        if (remainingIds.length > 0) {
          const nextId = remainingIds[0];
          const nextDiagram = s.diagrams[nextId];
          s.activeDiagramId = nextId;
          toast.info(`Switched to "${nextDiagram.name}"`);
        } else {
          s.activeDiagramId = null;
        }
      }
    });
    evictCanvasSnapshot(id);
  },

  restoreDiagram: (id: string) => {
    const entry = get().trash[id];
    if (!entry || get().diagrams[id]) return false;
    set((s) => {
      const restored = s.trash[id].diagram;
      if (restored.folderId && !s.folders[restored.folderId]) restored.folderId = undefined;
      s.diagrams[id] = restored;
      delete s.trash[id];
      if (!s.activeDiagramId) s.activeDiagramId = id;
    });
    return true;
  },

  purgeTrashedDiagram: (id: string) => {
    set((s) => {
      delete s.trash[id];
    });
  },

  emptyTrash: () => {
    set((s) => {
      s.trash = {};
    });
  },
});
