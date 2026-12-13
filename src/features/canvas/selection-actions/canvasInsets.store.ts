import { create } from "zustand";
import type { ScreenSize } from "./floatingToolbarPlacement";

/**
 * What covers the canvas, in screen pixels from each edge.
 *
 * The right rail (the inspector, the assistant chat) is drawn over the canvas, not beside it, so
 * the canvas reports itself wider than the part a reader can see. Anything that places something
 * "in view" — the floating toolbars, the anchor of an edge's toolbar — has to leave that part
 * out, or it lands behind the panel.
 */
interface CanvasInsetsState {
  right: number;
  setRight: (right: number) => void;
}

export const useCanvasInsetsStore = create<CanvasInsetsState>((set, get) => ({
  right: 0,
  setRight: (right) => {
    if (get().right !== right) set({ right });
  },
}));

/** The canvas as the reader sees it: what is left of its width once the right rail is out. */
export function visibleViewport(viewport: ScreenSize, rightInset: number): ScreenSize {
  return {
    width: Math.max(0, viewport.width - Math.max(0, rightInset)),
    height: viewport.height,
  };
}
