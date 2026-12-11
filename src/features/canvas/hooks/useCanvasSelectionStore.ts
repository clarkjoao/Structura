import { create } from "zustand";

interface CanvasSelectionState {
  selectedNodeId: string | null;
  selectedNodeIds: Set<string>;
  selectedEdgeId: string | null;
  selectedEdgeIds: Set<string>;
  /** Set when a drag gesture starts on an unselected node — used for draw.io drag-selection parity. */
  selectedBeforeDrag: Set<string>;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedNodeIds: (ids: Set<string> | ((prev: Set<string>) => Set<string>)) => void;
  setSelectedEdgeId: (id: string | null) => void;
  setSelectedEdgeIds: (ids: Set<string> | ((prev: Set<string>) => Set<string>)) => void;
  clearSelection: () => void;
}

/**
 * The two node-selection fields are one selection, not two.
 *
 * INVARIANT: `selectedNodeId === null || selectedNodeIds.has(selectedNodeId)`.
 *
 * `selectedNodeIds` is the selection; `selectedNodeId` is the *primary* member of it (the one the
 * element panel and the quick-actions toolbar describe). They drive different visuals — the
 * primary drives the panel and toolbar, the set drives dimming and React Flow's `selected` flag —
 * so letting them disagree renders a canvas where one node is described and another looks focused.
 * Every writer below re-establishes the invariant, so callers cannot leave the store inconsistent
 * by updating only one field.
 */
function derivePrimary(selectedNodeIds: Set<string>, current: string | null): string | null {
  if (current !== null && selectedNodeIds.has(current)) return current;
  return selectedNodeIds.values().next().value ?? null;
}

/**
 * The edges follow the same rule: `selectedEdgeIds` is the selection and `selectedEdgeId` its
 * primary member — the one the inspector and the collaboration presence describe.
 *
 * INVARIANT: `selectedEdgeId === null || selectedEdgeIds.has(selectedEdgeId)`.
 */
export const useCanvasSelectionStore = create<CanvasSelectionState>((set) => ({
  selectedNodeId: null,
  selectedNodeIds: new Set<string>(),
  selectedEdgeId: null,
  selectedEdgeIds: new Set<string>(),
  selectedBeforeDrag: new Set<string>(),
  setSelectedNodeId: (id) =>
    set((state) => {
      // Promoting a node that is not in the selection means the selection moved to it.
      if (id !== null && !state.selectedNodeIds.has(id)) {
        return { selectedNodeId: id, selectedNodeIds: new Set([id]) };
      }
      return { selectedNodeId: id };
    }),
  setSelectedNodeIds: (ids) =>
    set((state) => {
      const next = typeof ids === "function" ? ids(state.selectedNodeIds) : ids;
      // Dropping the primary from the selection demotes it to another member (or to nothing).
      return { selectedNodeIds: next, selectedNodeId: derivePrimary(next, state.selectedNodeId) };
    }),
  setSelectedEdgeId: (id) =>
    set((state) => {
      if (id === null) {
        return state.selectedEdgeIds.size === 0
          ? { selectedEdgeId: null }
          : { selectedEdgeId: null, selectedEdgeIds: new Set<string>() };
      }
      // Promoting an edge that is not in the selection means the selection moved to it.
      if (!state.selectedEdgeIds.has(id)) {
        return { selectedEdgeId: id, selectedEdgeIds: new Set([id]) };
      }
      return { selectedEdgeId: id };
    }),
  setSelectedEdgeIds: (ids) =>
    set((state) => {
      const next = typeof ids === "function" ? ids(state.selectedEdgeIds) : ids;
      // Dropping the primary from the selection demotes it to another member (or to nothing).
      return { selectedEdgeIds: next, selectedEdgeId: derivePrimary(next, state.selectedEdgeId) };
    }),
  clearSelection: () =>
    set({
      selectedNodeId: null,
      selectedNodeIds: new Set(),
      selectedEdgeId: null,
      selectedEdgeIds: new Set(),
      selectedBeforeDrag: new Set(),
    }),
}));
