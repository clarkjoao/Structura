import { createContext, useContext } from "react";
import { ELEMENT_PANEL_DEFAULT_WIDTH } from "@/features/canvas/preferences/element-panel-width";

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

/** A column that is open at its default width and cannot be changed: what a bare panel has. */
const FIXED_LAYOUT: PanelLayout = {
  width: ELEMENT_PANEL_DEFAULT_WIDTH,
  setWidth: () => {},
  collapsed: false,
  setCollapsed: () => {},
};

/**
 * The host provides the column's layout: the viewer keeps its own per instance, the editor's
 * (`EditorPanelLayout`) follows its preferences. Without one the column is fixed, so a bare panel
 * reads no store (ADR-0020).
 */
export const PanelLayoutContext = createContext<PanelLayout>(FIXED_LAYOUT);

export function usePanelLayout(): PanelLayout {
  return useContext(PanelLayoutContext);
}
