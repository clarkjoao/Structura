import type { ComponentProps } from "react";
import {
  EdgeStyle,
  getEffectiveConnectionStyle,
  type ConnectionStyle,
} from "@/features/diagram/model";
import { useEdgeEditing } from "../edgeEditing.context";
import { markerChangePatch } from "@/features/diagram/utils/connection-flow";
import { useCanvasSelectionStore } from "@/features/canvas/hooks/useCanvasSelectionStore";
import { EdgeToolbar } from "./EdgeToolbar";
import { useVisibleEdgeAnchor } from "./useVisibleEdgeAnchor";

type SelectedEdgeToolbarProps = Pick<
  ComponentProps<typeof EdgeToolbar>,
  "anchor" | "labelSize" | "edgeStyle" | "edgeColor"
> & {
  connectionId: string;
  /** The edge's path (SVG `d`), to keep the toolbar on the part of it that is on screen. */
  path?: string;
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
  path,
  anchor: edgeAnchor,
  ...display
}: SelectedEdgeToolbarProps) {
  const isPrimary = useCanvasSelectionStore(
    (s) => s.selectedEdgeId === connectionId || s.selectedEdgeIds.size <= 1,
  );
  const selectedEdgeIds = useCanvasSelectionStore((s) => s.selectedEdgeIds);
  // The arrowheads shown are what is drawn — the data flow included — not only what the edge
  // stored on its own style, so setting the flow in the panel moves them here.
  const editing = useEdgeEditing();
  const connection = editing.useConnection(connectionId);
  const anchor = useVisibleEdgeAnchor(path, edgeAnchor);
  if (!isPrimary) return null;
  const effective = connection ? getEffectiveConnectionStyle(connection) : undefined;

  const targets = selectedEdgeIds.has(connectionId) ? [...selectedEdgeIds] : [connectionId];
  const { updateConnections, removeElements, resetEdgeControlPoints, activeDiagramId } =
    editing.actions();
  const restyle = (patch: Partial<ConnectionStyle>) =>
    updateConnections(targets, (c) => ({
      style: { ...(c.style ?? {}), ...patch } as ConnectionStyle,
    }));

  return (
    <EdgeToolbar
      {...display}
      anchor={anchor}
      markerStart={effective?.markerStart}
      markerEnd={effective?.markerEnd}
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
      onMarkerStartChange={(cap) =>
        updateConnections(targets, (c) => markerChangePatch(c, "start", cap))
      }
      onMarkerEndChange={(cap) =>
        updateConnections(targets, (c) => markerChangePatch(c, "end", cap))
      }
    />
  );
}
