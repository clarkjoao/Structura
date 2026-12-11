import type { Connection, ConnectionInteraction, ConnectionKind } from "@/features/diagram";
import { resolveConnectionSemantics } from "@/features/diagram";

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
