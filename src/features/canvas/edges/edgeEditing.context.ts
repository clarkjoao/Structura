import { createContext, useContext, type ComponentProps, type ComponentType } from "react";
import type { SelectedEdgeToolbar } from "./components/SelectedEdgeToolbar";
import type { Connection } from "@/features/diagram/model";
import type { DiagramStore } from "@/features/diagram/store/store.types";

/** What an edge changes in the diagram: its control points, its label, its style, its removal. */
export type EdgeEditingActions = Pick<
  DiagramStore,
  | "resetEdgeControlPoints"
  | "setEdgeControlPoints"
  | "addEdgeControlPoint"
  | "removeEdgeControlPoint"
  | "setEdgeLabelOffset"
  | "updateConnections"
  | "removeElements"
> & { activeDiagramId: string | null };

/**
 * How an edge reaches the diagram it edits (ADR-0020). The read-only viewer edits nothing and holds
 * no store, so the default is a diagram with no connection and actions that do nothing; the editor
 * provides its store's (`EditorCanvasProviders`). The two hooks are called once per edge and are the
 * same function for the life of the provider, as are the actions: they are read, not subscribed to.
 */
export interface EdgeEditing {
  useActiveDiagramId: () => string | null;
  useConnection: (connectionId: string) => Connection | undefined;
  actions: () => EdgeEditingActions;
  /** The toolbar of the selected edge: it restyles and removes, so only the editor has one. */
  Toolbar: ComponentType<ComponentProps<typeof SelectedEdgeToolbar>> | null;
}

const NO_ACTIONS: EdgeEditingActions = {
  activeDiagramId: null,
  resetEdgeControlPoints: () => {},
  setEdgeControlPoints: () => {},
  addEdgeControlPoint: () => {},
  removeEdgeControlPoint: () => {},
  setEdgeLabelOffset: () => {},
  updateConnections: () => {},
  removeElements: () => {},
};

const NO_EDGE_EDITING: EdgeEditing = {
  useActiveDiagramId: () => null,
  useConnection: () => undefined,
  actions: () => NO_ACTIONS,
  Toolbar: null,
};

export const EdgeEditingContext = createContext<EdgeEditing>(NO_EDGE_EDITING);

export const useEdgeEditing = (): EdgeEditing => useContext(EdgeEditingContext);
