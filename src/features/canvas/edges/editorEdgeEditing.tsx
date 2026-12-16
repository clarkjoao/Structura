import { useActiveDiagramId, useConnection } from "@/features/diagram/store";
import { useDiagramStore } from "@/features/diagram/store/diagram.store";
import type { ReactNode } from "react";
import { SelectedEdgeToolbar } from "./components/SelectedEdgeToolbar";
import { EdgeEditingContext, type EdgeEditing } from "./edgeEditing.context";

/** The editor's edges edit the diagram in its store. */
const EDITOR_EDGE_EDITING: EdgeEditing = {
  useActiveDiagramId,
  useConnection,
  actions: () => useDiagramStore.getState(),
  Toolbar: SelectedEdgeToolbar,
};

/** Provides the editor's edge editing: what the editor's routes and the edge tests mount. */
export function EditorEdgeEditing({ children }: { children: ReactNode }) {
  return (
    <EdgeEditingContext.Provider value={EDITOR_EDGE_EDITING}>
      {children}
    </EdgeEditingContext.Provider>
  );
}
