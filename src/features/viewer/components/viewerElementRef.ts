/** A node or an edge of the viewer, by its id. */
export interface ViewerElementRef {
  kind: "component" | "connection";
  id: string;
}
