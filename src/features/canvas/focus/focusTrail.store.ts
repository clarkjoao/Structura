import { create, createStore, type StateCreator } from "zustand";
import { createScopedStore } from "../state/scopedStore";

/** How many jumps the trail remembers; the oldest is dropped past this. */
export const MAX_FOCUS_TRAIL = 20;

/** Where the author was before a "go to": what to put back when they go back. */
export interface FocusTrailEntry {
  /** The selected nodes, primary first. */
  nodeIds: string[];
  /** The selected edges, primary first. */
  edgeIds: string[];
  viewport: { x: number; y: number; zoom: number };
  /** The primary element's name when the entry was pushed, for the "Back to …" button. */
  label: string;
}

interface FocusTrailState {
  /** The last entry is the most recent. */
  entries: FocusTrailEntry[];
  push: (entry: FocusTrailEntry) => void;
  pop: () => FocusTrailEntry | undefined;
  clear: () => void;
}

/**
 * The chain of "go to" jumps from the inspector (a peer in the Connections tab, a reference).
 * In memory only: it is not part of the diagram, not undoable and not shared. It lives in a store
 * because the inspector remounts on every selection and could not hold it.
 */
const focusTrailState: StateCreator<FocusTrailState> = (set, get) => ({
  entries: [],
  push: (entry) => set((state) => ({ entries: [...state.entries, entry].slice(-MAX_FOCUS_TRAIL) })),
  pop: () => {
    const entries = get().entries;
    const top = entries[entries.length - 1];
    if (top) set({ entries: entries.slice(0, -1) });
    return top;
  },
  clear: () => {
    if (get().entries.length > 0) set({ entries: [] });
  },
});

export const useFocusTrailStore = create<FocusTrailState>(focusTrailState);

/** The trail of a viewer, scoped to it; the editor keeps `useFocusTrailStore`. */
export const FocusTrail = createScopedStore<FocusTrailState>(useFocusTrailStore, () =>
  createStore(focusTrailState),
);
