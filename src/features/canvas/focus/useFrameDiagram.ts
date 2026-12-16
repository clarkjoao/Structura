import { useCallback } from "react";
import { useReactFlow, useStoreApi } from "@xyflow/react";
import { useDiagramStore } from "@/features/diagram/store/diagram.store";
import type { KindOverlay } from "@/features/diagram-kinds/kind.types";
import { kindOverlayFor } from "@/features/diagram-kinds/overlay";
import { frameDiagram, type FrameDiagramOptions } from "./frameDiagram";

/**
 * The editor's side of framing: it reads the active diagram from the editor's store. The viewer
 * never imports this file; it hands `frameDiagram` the overlay of the diagram it was given.
 */

/** The active diagram's kind overlay (the phase band), if it draws one. */
export function activeKindOverlay(): KindOverlay | null {
  const state = useDiagramStore.getState();
  return kindOverlayFor(state.activeDiagramId ? state.diagrams[state.activeDiagramId] : null);
}

/** `frameDiagram` for the canvas under the current React Flow provider. */
export function useFrameDiagram(): (options?: FrameDiagramOptions) => Promise<boolean> {
  const instance = useReactFlow();
  const store = useStoreApi();
  return useCallback(
    (options?: FrameDiagramOptions) =>
      frameDiagram(instance, store.getState(), activeKindOverlay(), options),
    [instance, store],
  );
}
