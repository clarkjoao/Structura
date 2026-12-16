import { create, createStore, type StateCreator } from "zustand";
import { createScopedStore } from "../state/scopedStore";

/**
 * What a reader asked to see of a shared element's hidden edges: "Show the N
 * edges". A view state, per window, never saved — the diagram keeps its mode.
 */
interface SharedRevealState {
  originals: ReadonlySet<string>;
  toggleOriginal: (originalId: string) => void;
  clear: () => void;
}

const NONE: ReadonlySet<string> = new Set();

const sharedRevealState: StateCreator<SharedRevealState> = (set) => ({
  originals: NONE,
  toggleOriginal: (originalId) =>
    set((state) => {
      const next = new Set(state.originals);
      if (next.has(originalId)) next.delete(originalId);
      else next.add(originalId);
      return { originals: next };
    }),
  clear: () => set({ originals: NONE }),
});

export const useSharedRevealStore = create<SharedRevealState>(sharedRevealState);

/** What one viewer revealed, scoped to it; the editor keeps `useSharedRevealStore`. */
export const SharedReveal = createScopedStore<SharedRevealState>(useSharedRevealStore, () =>
  createStore(sharedRevealState),
);
