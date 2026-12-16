import type { ReactNode } from "react";
import { useCanvasPreferencesStore } from "@/features/canvas/preferences";
import { PanelLayoutContext } from "./panelFrame.context";

/** The editor's inspector column: its width and folding are preferences of this browser. */
export function EditorPanelLayout({ children }: { children: ReactNode }) {
  const width = useCanvasPreferencesStore((s) => s.elementPanelWidth);
  const setWidth = useCanvasPreferencesStore((s) => s.setElementPanelWidth);
  const collapsed = useCanvasPreferencesStore((s) => s.elementPanelCollapsed);
  const setCollapsed = useCanvasPreferencesStore((s) => s.setElementPanelCollapsed);
  return (
    <PanelLayoutContext.Provider value={{ width, setWidth, collapsed, setCollapsed }}>
      {children}
    </PanelLayoutContext.Provider>
  );
}
