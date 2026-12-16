import { useMemo, useState } from "react";
import type { Diagram } from "@/features/diagram/model";
import ElementPanel from "@/features/canvas/panels/ElementPanel/index";
import { PanelSourceProvider } from "@/features/canvas/panels/ElementPanel/PanelSourceProvider";
import {
  DEFAULT_PANEL_EXTENSIONS,
  PanelExtensionsContext,
  type PanelExtensions,
} from "@/features/canvas/panels/ElementPanel/panelExtensions.context";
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
  // The tab last used per element type is remembered for this viewer only, never shared with another
  // viewer on the page or with the editor's preferences.
  const [tabs, setTabs] = useState<Readonly<Record<string, string>>>({});
  const extensions = useMemo<PanelExtensions>(
    () => ({
      ...DEFAULT_PANEL_EXTENSIONS,
      useStoredTab: (key) => [
        tabs[key],
        (tab) => setTabs((current) => ({ ...current, [key]: tab })),
      ],
    }),
    [tabs],
  );
  return (
    <PanelExtensionsContext.Provider value={extensions}>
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
    </PanelExtensionsContext.Provider>
  );
}
