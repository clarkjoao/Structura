import type {
  Connection,
  ConnectionDirection,
  ConnectionInteraction,
  ConnectionKind,
} from "@/features/diagram";
import { resolveConnectionSemantics } from "@/features/diagram/model";

/**
 * Writes the new vocabulary and retires the old: whatever the legacy intent said is carried into
 * `interaction` and `kind` first, so changing one does not lose the other.
 */
export function semanticsPatch(
  conn: Connection,
  patch: Partial<Pick<Connection, "interaction" | "kind">>,
): Partial<Omit<Connection, "id">> {
  const semantics = resolveConnectionSemantics(conn);
  return {
    interaction: semantics.interaction,
    kind: semantics.kind,
    ...patch,
    intent: undefined,
    transportPreset: undefined,
    communicationType: undefined,
  };
}

/** Sets the interaction; the interaction drives the stroke, so what an earlier choice pinned goes. */
export function interactionPatch(
  conn: Connection,
  interaction: ConnectionInteraction,
): Partial<Omit<Connection, "id">> {
  const style = conn.style && { ...conn.style };
  if (style) {
    delete style.strokeStyle;
    delete style.strokeWidth;
    delete style.animated;
  }
  return {
    ...semanticsPatch(conn, { interaction }),
    style: style && Object.keys(style).length > 0 ? style : undefined,
  };
}

export function kindPatch(conn: Connection, kind: ConnectionKind): Partial<Omit<Connection, "id">> {
  return semanticsPatch(conn, { kind });
}

/** The data flows an author can choose, in the order the panels offer them. */
export const DATA_FLOWS = ["unidirectional", "backward", "bidirectional"] as const;
export type DataFlow = (typeof DATA_FLOWS)[number];

/** The i18n key of each flow under `connectionPanel.flow`. */
export const FLOW_KEYS: Record<DataFlow, string> = {
  unidirectional: "forward",
  backward: "backward",
  bidirectional: "both",
};

/** A stored direction as one of the three flows; the pre-v16 `reverse` reads as backward. */
export function flowOf(conn: Pick<Connection, "direction">): DataFlow {
  const direction: ConnectionDirection | undefined = conn.direction;
  if (direction === "bidirectional") return "bidirectional";
  if (direction === "backward" || direction === "reverse") return "backward";
  return "unidirectional";
}

/** Sets where the data flows. The default is not written, so an edge nobody turned hashes as before. */
export function flowPatch(flow: DataFlow): Partial<Omit<Connection, "id">> {
  return { direction: flow === "unidirectional" ? undefined : flow };
}

/** Whether arrowheads stored on the edge's own style override its data flow. */
export function hasHandSetArrowheads(conn: Pick<Connection, "style">): boolean {
  return conn.style?.markerStart !== undefined || conn.style?.markerEnd !== undefined;
}

/** Gives the arrowheads back to the data flow: what was pinned on the style goes. */
export function resetArrowheadsPatch(
  conn: Pick<Connection, "style">,
): Partial<Omit<Connection, "id">> {
  const style = conn.style && { ...conn.style };
  if (style) {
    delete style.markerStart;
    delete style.markerEnd;
  }
  return { style: style && Object.keys(style).length > 0 ? style : undefined };
}
