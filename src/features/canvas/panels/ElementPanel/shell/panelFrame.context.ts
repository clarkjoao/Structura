import { createContext, useContext } from "react";
import { useCanvasPreferencesStore } from "@/features/canvas/preferences";

export const PanelFrameContext = createContext<{ collapse: () => void } | null>(null);

/** The frame's controls for a header that wants a "fold" button; null outside a frame. */
export function usePanelFrame() {
  return useContext(PanelFrameContext);
}

/** How wide the docked column is and whether it is folded. */
export interface PanelLayout {
  width: number;
  setWidth: (width: number) => void;
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
}

/**
 * A host that keeps its own layout (the viewer) provides it here; without one the column follows
 * the editor's preferences, which is what the editor wants and a reader must not touch.
 */
export const PanelLayoutContext = createContext<PanelLayout | null>(null);

export function usePanelLayout(): PanelLayout {
  const own = useContext(PanelLayoutContext);
  const width = useCanvasPreferencesStore((s) => s.elementPanelWidth);
  const setWidth = useCanvasPreferencesStore((s) => s.setElementPanelWidth);
  const collapsed = useCanvasPreferencesStore((s) => s.elementPanelCollapsed);
  const setCollapsed = useCanvasPreferencesStore((s) => s.setElementPanelCollapsed);
  return own ?? { width, setWidth, collapsed, setCollapsed };
}
