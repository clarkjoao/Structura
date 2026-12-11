import type { ComponentProps } from "react";
import { EdgeStyle, useDiagramStore, type ConnectionStyle } from "@/features/diagram";
import { useCanvasSelectionStore } from "@/features/canvas/hooks/useCanvasSelectionStore";
import { EdgeToolbar } from "./EdgeToolbar";

type SelectedEdgeToolbarProps = Pick<
  ComponentProps<typeof EdgeToolbar>,
  "anchor" | "labelSize" | "edgeStyle" | "edgeColor" | "markerStart" | "markerEnd"
> & {
  connectionId: string;
  /** Whether this edge has control points to reset. */
  canReset: boolean;
};

/**
 * The floating toolbar of a selected edge. With several edges selected only the primary one draws
 * it — one toolbar for the whole selection, not one per edge — and what it does applies to every
 * selected edge as one undo step.
 *
 * It subscribes to the selection itself, and is only mounted by an edge that is selected, so the
 * rest of the edges do not follow the selection store.
 */
export function SelectedEdgeToolbar({
  connectionId,
  canReset,
  ...display
}: SelectedEdgeToolbarProps) {
  const isPrimary = useCanvasSelectionStore(
    (s) => s.selectedEdgeId === connectionId || s.selectedEdgeIds.size <= 1,
  );
  const selectedEdgeIds = useCanvasSelectionStore((s) => s.selectedEdgeIds);
  if (!isPrimary) return null;

  const targets = selectedEdgeIds.has(connectionId) ? [...selectedEdgeIds] : [connectionId];
  const { updateConnections, removeElements, resetEdgeControlPoints, activeDiagramId } =
    useDiagramStore.getState();
  const restyle = (patch: Partial<ConnectionStyle>) =>
    updateConnections(targets, (c) => ({
      style: { ...(c.style ?? {}), ...patch } as ConnectionStyle,
    }));

  return (
    <EdgeToolbar
      {...display}
      canReset={canReset}
      centered={targets.length > 1}
      routeConnectionId={targets.length === 1 ? connectionId : undefined}
      onReset={() => {
        if (!activeDiagramId) return;
        for (const id of targets) resetEdgeControlPoints(activeDiagramId, id);
      }}
      onDelete={() => removeElements([], targets)}
      onStyleChange={(style) => {
        restyle({ edgeStyle: style });
        // A new style starts clean: drop control points the old one drew.
        if (activeDiagramId && (style === EdgeStyle.Editable || style === EdgeStyle.EditableStep)) {
          for (const id of targets) resetEdgeControlPoints(activeDiagramId, id);
        }
      }}
      onColorChange={(color) => restyle({ color })}
      onMarkerStartChange={(cap) => restyle({ markerStart: cap })}
      onMarkerEndChange={(cap) => restyle({ markerEnd: cap })}
    />
  );
}
