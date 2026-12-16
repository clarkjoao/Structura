import { createRoot } from "react-dom/client";
import { StructuraView, type StructuraViewProps } from "./StructuraView";

export type { StructuraViewProps } from "./StructuraView";
export { validateDiagram, isDiagram, type DiagramValidation } from "./diagramCheck";

/** A mounted viewer: change what it shows, or take it down. */
export interface StructuraViewHandle {
  update(props: StructuraViewProps): void;
  destroy(): void;
}

/**
 * Mounts the viewer into `element` for a page without React (React ships inside this entry).
 * The same component the React entry exports, in the same Shadow DOM.
 */
export function mount(element: HTMLElement, props: StructuraViewProps): StructuraViewHandle {
  const root = createRoot(element);
  root.render(<StructuraView {...props} />);
  return {
    update: (next) => root.render(<StructuraView {...next} />),
    destroy: () => root.unmount(),
  };
}
