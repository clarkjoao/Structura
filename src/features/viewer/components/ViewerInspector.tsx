import type { Diagram } from "@/features/diagram/model";
import ElementPanel from "@/features/canvas/panels/ElementPanel/index";
import { PanelSourceProvider } from "@/features/canvas/panels/ElementPanel/PanelSourceProvider";
import { PanelRailContext } from "@/components/panelRail.context";
import type { ViewerElementRef } from "./viewerElementRef";

interface ViewerInspectorProps {
  diagram: Diagram;
  selected: ViewerElementRef | null;
  /** The inspector's close button: back to the diagram's own panel. */
  onClearSelection: () => void;
  onFocusElement: (componentId: string) => void;
  onFocusBack: () => void;
}

/**
 * The editor's inspector, showing the diagram the viewer was handed and changing nothing.
 *
 * Rendered inside the viewer's canvas providers, so it shares the canvas's highlight with the
 * Connections tab. Loaded on first use (`ViewerSidePanels`): it brings the panels' code, which a reader who never
 * opens it does not need.
 */
export default function ViewerInspector({
  diagram,
  selected,
  onClearSelection,
  onFocusElement,
  onFocusBack,
}: ViewerInspectorProps) {
  return (
    <PanelSourceProvider diagram={diagram} readOnly>
      <PanelRailContext.Provider value>
        <ElementPanel
          key={selected ? `${selected.kind}:${selected.id}` : "diagram"}
          selectedElementId={selected?.kind === "component" ? selected.id : null}
          selectedEdgeId={selected?.kind === "connection" ? selected.id : null}
          onFocusElement={onFocusElement}
          onFocusBack={onFocusBack}
          onClose={onClearSelection}
        />
      </PanelRailContext.Provider>
    </PanelSourceProvider>
  );
}
