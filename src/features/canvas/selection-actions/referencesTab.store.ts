import { create, createStore, type StateCreator } from "zustand";
import { createScopedStore } from "../state/scopedStore";

/**
 * A request to show an element's references (the Connections tab) in the inspector: from the toolbar's Refs
 * button, or a shared chip or badge picked on the canvas. The inspector takes it once and clears
 * it, so the tab it remembers for the type is otherwise left alone.
 */
interface ReferencesTabState {
  requestedFor: string | null;
  clear: () => void;
}

const referencesTabState: StateCreator<ReferencesTabState> = (set) => ({
  requestedFor: null,
  clear: () => set({ requestedFor: null }),
});

export const useReferencesTabStore = create<ReferencesTabState>(referencesTabState);

/** The request of one viewer, scoped to it; the editor keeps `useReferencesTabStore`. */
export const ReferencesTab = createScopedStore<ReferencesTabState>(useReferencesTabStore, () =>
  createStore(referencesTabState),
);
