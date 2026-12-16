import { usePresenceHighlight } from "@/features/canvas/contexts/PresenceHighlightContext";
import type { Point } from "@/features/diagram";
import { EDGE_LABEL_Z_INDEX } from "../../core/stacking";
import { EdgeLabelPortal } from "../EdgeLabelPortal";

interface CollabEdgeHighlightProps {
  edgeId: string;
  edgePath: string;
  labelPoint: Point;
}

/**
 * Renders a collaborator's highlight ring + name badge over an edge. Isolated
 * from the editing core so presence updates never recompute edge geometry.
 */
export function CollabEdgeHighlight({ edgeId, edgePath, labelPoint }: CollabEdgeHighlightProps) {
  const collabHighlight = usePresenceHighlight(edgeId);
  if (!collabHighlight) return null;

  return (
    <>
      <path
        d={edgePath}
        strokeWidth={4}
        stroke={collabHighlight.color}
        fill="none"
        strokeOpacity={0.5}
        style={{ pointerEvents: "none" }}
      />
      <EdgeLabelPortal>
        <div
          className="absolute pointer-events-none text-[9px] font-semibold
                     text-white px-1.5 py-0.5 rounded-full whitespace-nowrap"
          style={{
            zIndex: EDGE_LABEL_Z_INDEX,
            transform: `translate(-50%, -50%) translate(${labelPoint.x}px, ${labelPoint.y}px)`,
            backgroundColor: collabHighlight.color,
          }}
        >
          {collabHighlight.userName}
        </div>
      </EdgeLabelPortal>
    </>
  );
}
