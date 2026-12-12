import { EdgeMarker } from "../enums";
import type { Connection, ConnectionDirection } from "../model/connection.types";
import { getEffectiveConnectionStyle } from "../model/connection-defaults";

/**
 * Which arrowheads each data flow draws. The marker controls of the edge toolbar and the "Data
 * flow" setting of the panels are two ways to say the same thing, so a pick on one is read back
 * by the other: this is the table that joins them.
 */
const FLOW_OF_MARKERS: ReadonlyArray<{
  start: EdgeMarker;
  end: EdgeMarker;
  direction: ConnectionDirection | undefined;
}> = [
  { start: EdgeMarker.None, end: EdgeMarker.ArrowClosed, direction: undefined },
  { start: EdgeMarker.ArrowClosed, end: EdgeMarker.None, direction: "backward" },
  { start: EdgeMarker.ArrowClosed, end: EdgeMarker.ArrowClosed, direction: "bidirectional" },
];

/**
 * What changing one arrowhead from the toolbar writes. A result that is one of the three data
 * flows is stored as that flow, with nothing pinned on the edge's style, so the panel's "Data
 * flow" shows it and there is no hand-set override to explain. Anything else (an open arrow, no
 * arrowhead at all) is stored on the style, both ends together, as the author drew it.
 */
export function markerChangePatch(
  conn: Connection,
  end: "start" | "end",
  marker: EdgeMarker,
): Partial<Omit<Connection, "id">> {
  const current = getEffectiveConnectionStyle(conn);
  const next = {
    start: end === "start" ? marker : current.markerStart,
    end: end === "end" ? marker : current.markerEnd,
  };
  const { markerStart: _start, markerEnd: _end, ...rest } = conn.style ?? {};
  const flow = FLOW_OF_MARKERS.find((f) => f.start === next.start && f.end === next.end);
  if (flow) {
    return {
      direction: flow.direction,
      style: Object.keys(rest).length > 0 ? rest : undefined,
    };
  }
  return { style: { ...rest, markerStart: next.start, markerEnd: next.end } };
}
