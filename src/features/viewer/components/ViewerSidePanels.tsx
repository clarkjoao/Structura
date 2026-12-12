import { Suspense, lazy } from "react";
import { PanelRight, Route } from "lucide-react";
import { useTranslation } from "react-i18next";
import { PanelRail, PanelRailButton } from "@/components/PanelRail";
import type { Diagram, Flow } from "@/features/diagram/model";
import {
  PanelLayoutContext,
  type PanelLayout,
} from "@/features/canvas/panels/ElementPanel/shell/panelFrame.context";
import type { ViewerElementRef } from "./viewerElementRef";
import ViewerFlowsPanel from "./ViewerFlowsPanel";

/**
 * The inspector's code loads when the reader first opens it, not with the viewer. The flows list
 * is small and is part of it: a reader who came to read a flow should not wait for one.
 */
const ViewerInspector = lazy(() => import("./ViewerInspector"));

/** The rail's own width (`PanelRail`: w-10), which the canvas has to leave free beside it. */
export const VIEWER_RAIL_WIDTH = 40;

/** One docked panel at a time, as in the editor. */
export type ViewerPanelId = "inspector" | "flows";

interface ViewerSidePanelsProps {
  diagram: Diagram;
  flows: readonly Flow[];
  /** The panel that is open, if any. */
  open: ViewerPanelId | null;
  onOpenChange: (panel: ViewerPanelId | null) => void;
  /** Width of the docked column; the panels share it. */
  width: number;
  onWidthChange: (width: number) => void;
  /** A flow is being read: its list steps aside for the reading rail. */
  readingFlowId: string | null;
  onPlayFlow: (flowId: string) => void;
  selected: ViewerElementRef | null;
  /** Distance from the top the viewer starts at (a banner above it). */
  offsetTop: number;
  onClearSelection: () => void;
  onFocusElement: (componentId: string) => void;
  onFocusBack: () => void;
}

/**
 * The viewer's right edge: the editor's panel rail and, beside it, the panel the reader opened —
 * the inspector or the flows list, read-only. Laid over the canvas's right edge (the canvas
 * leaves the room), never in a flex row with it: React Flow measures its container once.
 */
export function ViewerSidePanels({
  diagram,
  flows,
  open,
  onOpenChange,
  width,
  onWidthChange,
  readingFlowId,
  onPlayFlow,
  selected,
  offsetTop,
  onClearSelection,
  onFocusElement,
  onFocusBack,
}: ViewerSidePanelsProps) {
  const { t } = useTranslation();
  // Each panel folds through the layout it is given: closing it is the same as folding it.
  const layout: PanelLayout = {
    width,
    setWidth: onWidthChange,
    collapsed: false,
    setCollapsed: (collapsed) => {
      if (collapsed) onOpenChange(null);
    },
  };
  const toggle = (panel: ViewerPanelId) => onOpenChange(open === panel ? null : panel);
  return (
    <div
      className="absolute right-0 z-20 flex items-stretch"
      style={{ top: offsetTop, bottom: 0 }}
      data-testid="viewer-side-panels"
    >
      <PanelLayoutContext.Provider value={layout}>
        <Suspense fallback={null}>
          {open === "inspector" && (
            <ViewerInspector
              diagram={diagram}
              selected={selected}
              onClearSelection={onClearSelection}
              onFocusElement={onFocusElement}
              onFocusBack={onFocusBack}
            />
          )}
          {open === "flows" && !readingFlowId && (
            <ViewerFlowsPanel
              diagram={diagram}
              flows={flows}
              readingFlowId={readingFlowId}
              onPlay={onPlayFlow}
              onClose={() => onOpenChange(null)}
            />
          )}
        </Suspense>
      </PanelLayoutContext.Provider>
      <PanelRail label={t("viewerPanels.rail")}>
        <PanelRailButton
          label={t("panelShell.inspector")}
          icon={<PanelRight className="h-4 w-4" />}
          active={open === "inspector"}
          onClick={() => toggle("inspector")}
        />
        {flows.length > 0 && (
          <PanelRailButton
            label={t("flows.panelTitle")}
            icon={<Route className="h-4 w-4" />}
            active={open === "flows" || Boolean(readingFlowId)}
            onClick={() => toggle("flows")}
          />
        )}
      </PanelRail>
    </div>
  );
}
