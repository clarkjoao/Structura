import type { ReactNode } from "react";
import {
  useActiveDiagram,
  useActiveDiagramId,
  useAllServices,
  useComponent,
  useConnections,
  useDiagramActions,
  useDiagramStore,
  useResolvedComponents,
  useResolvedNodeLayouts,
} from "@/features/diagram/store";
import { PanelStoreContext, type PanelStoreBindings } from "./panelSource";

const EDITOR_PANEL_STORE: PanelStoreBindings = {
  useActiveDiagram,
  useActiveDiagramId,
  useDiagrams: () => useDiagramStore((state) => state.diagrams),
  useResolvedComponents,
  useComponent,
  useConnections,
  useActiveFlows: () =>
    useDiagramStore((state) =>
      state.activeDiagramId ? state.diagrams[state.activeDiagramId]?.snapshot.flows : undefined,
    ),
  useResolvedNodeLayouts,
  useAllServices,
  useActions: useDiagramActions,
};

/** The editor's panels read the workspace store; the read-only viewer's read their source (ADR-0020). */
export function EditorPanelStore({ children }: { children: ReactNode }) {
  return (
    <PanelStoreContext.Provider value={EDITOR_PANEL_STORE}>{children}</PanelStoreContext.Provider>
  );
}
