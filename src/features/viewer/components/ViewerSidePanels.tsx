import { Suspense, lazy } from "react";
import { PanelRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { PanelRail, PanelRailButton } from "@/components/PanelRail";
import type { Diagram } from "@/features/diagram/model";
import type { PanelLayout } from "@/features/canvas/panels/ElementPanel/shell/panelFrame.context";
import type { ViewerElementRef } from "./viewerElementRef";

/** The inspector's code loads when the reader first opens it, not with the viewer. */
const ViewerInspector = lazy(() => import("./ViewerInspector"));

/** The rail's own width (`PanelRail`: w-10), which the canvas has to leave free beside it. */
export const VIEWER_RAIL_WIDTH = 40;

interface ViewerSidePanelsProps {
  diagram: Diagram;
  selected: ViewerElementRef | null;
  layout: PanelLayout;
  /** Distance from the top the viewer starts at (a banner above it). */
  offsetTop: number;
  onClearSelection: () => void;
  onFocusElement: (componentId: string) => void;
  onFocusBack: () => void;
}

/**
 * The viewer's right edge: the editor's panel rail with its Inspector button, and the inspector
 * beside it, read-only. Laid over the canvas's right edge (the canvas leaves the room), never in
 * a flex row with it: React Flow measures its container once.
 */
export function ViewerSidePanels({
  diagram,
  selected,
  layout,
  offsetTop,
  onClearSelection,
  onFocusElement,
  onFocusBack,
}: ViewerSidePanelsProps) {
  const { t } = useTranslation();
  const opened = !layout.collapsed;
  return (
    <div
      className="absolute right-0 z-20 flex items-stretch"
      style={{ top: offsetTop, bottom: 0 }}
      data-testid="viewer-side-panels"
    >
      {opened && (
        <Suspense fallback={null}>
          <ViewerInspector
            diagram={diagram}
            selected={selected}
            layout={layout}
            onClearSelection={onClearSelection}
            onFocusElement={onFocusElement}
            onFocusBack={onFocusBack}
          />
        </Suspense>
      )}
      <PanelRail label={t("viewerPanels.rail")}>
        <PanelRailButton
          label={t("panelShell.inspector")}
          icon={<PanelRight className="h-4 w-4" />}
          active={opened}
          onClick={() => layout.setCollapsed(opened)}
        />
      </PanelRail>
    </div>
  );
}
