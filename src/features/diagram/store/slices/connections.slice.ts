import type { Connection, Diagram, VersionDiff } from "../../model/diagram.types";
import type { EdgeStyle } from "../../model/connection.types";
import { EdgeStyle as EdgeStyleEnum } from "../../enums";
import { generateId } from "../../utils/generate-id";
import type { AppState } from "../store.types";
import type { ConnectionBatchPatch } from "../actions.types";
import { repairFlowsAfterRemovingDiagramElements } from "../../utils/flow-repair";
import { STRUCTURAL_MUTATION_MARKER } from "../store.constants";
import { pushHistory } from "./history.slice";
import { getActiveDiagram, touchDiagram } from "../helpers/get-active-diagram";
import { publishSewNotices } from "../helpers/publish-sew-notices";
import { resolveActiveVersion, writableConnection } from "../helpers/version-helpers";
import { mutateRemoveConnectionInVersion } from "../../utils/version-mutations";
import { canBeConnectionSource, canBeConnectionTarget } from "../../model/connection-rules";
import { swapConnectionEndsKeepingArrows } from "../../utils/connection-semantics-migration";
import { isHexColor, planTechnologyColors } from "../../utils/technology-colors";
import { technologyKey } from "../../utils/legend";
import { resolveVersionSnapshot } from "../../utils/version.utils";

/**
 * The source component's type, looked up where the active scene can see it: a
 * node added by a scene lives in the scene, not in the base snapshot, and a
 * connection drawn from it has to be judged by the same rule.
 */
export function sourceTypeIn(diagram: Diagram, sourceId: string): string | undefined {
  const scene = resolveActiveVersion(diagram);
  return scene?.addedComponents?.[sourceId]?.type ?? diagram.snapshot.components[sourceId]?.type;
}

/**
 * A new connection, before it is written anywhere. Only a side the user
 * actually drew from/to is stored; the defaults stay unwritten.
 */
export function buildConnection(
  sourceId: string,
  targetId: string,
  label: string,
  edgeStyle: EdgeStyle = EdgeStyleEnum.EditableStep,
  sides: Pick<Connection, "sourceSide" | "targetSide"> = {},
): Connection {
  return {
    id: generateId("conn"),
    sourceId,
    targetId,
    label,
    style: {
      edgeStyle,
    },
    ...(sides.sourceSide ? { sourceSide: sides.sourceSide } : {}),
    ...(sides.targetSide ? { targetSide: sides.targetSide } : {}),
  };
}

/** Writes `connection` into the active scene when there is one, else the base snapshot. */
export function writeConnection(
  d: Diagram,
  scene: VersionDiff | null,
  connection: Connection,
): void {
  if (scene) {
    scene.addedConnections[connection.id] = connection;
  } else {
    d.snapshot.connections[connection.id] = connection;
  }
}

export const connectionsSlice = (
  set: (fn: (state: AppState) => void) => void,
  get: () => AppState,
) => ({
  /**
   * Creates a connection, or returns `null` when the source is a type nothing
   * may leave — see `canBeConnectionSource`. Refusing here rather than at the
   * handles is what makes the rule hold for quick insert, generation, an LLM
   * patch and a scene, none of which go through a handle.
   */
  addConnection: (
    sourceId: string,
    targetId: string,
    label: string,
    edgeStyle: EdgeStyle = EdgeStyleEnum.EditableStep,
    sides: Pick<Connection, "sourceSide" | "targetSide"> = {},
  ): Connection | null => {
    const state = get();
    const active = state.diagrams[state.activeDiagramId ?? ""];
    if (active && !canBeConnectionSource(sourceTypeIn(active, sourceId) ?? "")) return null;
    if (active && !canBeConnectionTarget(sourceTypeIn(active, targetId) ?? "")) return null;

    const connection = buildConnection(sourceId, targetId, label, edgeStyle, sides);
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d) return;
      const scene = resolveActiveVersion(d);
      if (!scene) pushHistory(state, STRUCTURAL_MUTATION_MARKER);
      writeConnection(d, scene, connection);
      touchDiagram(d);
    });
    return connection;
  },

  updateConnection: (id: string, patch: Partial<Omit<Connection, "id">>) => {
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d) return;
      // Repointing a source is another way to create what `addConnection`
      // refuses, so the same rule applies to the patch.
      if (patch.sourceId !== undefined) {
        const sourceType = d.snapshot.components[patch.sourceId]?.type;
        if (sourceType !== undefined && !canBeConnectionSource(sourceType)) return;
      }
      if (patch.targetId !== undefined) {
        const targetType = d.snapshot.components[patch.targetId]?.type;
        if (targetType !== undefined && !canBeConnectionTarget(targetType)) return;
      }
      const scene = resolveActiveVersion(d);
      const inScene = !!(scene && (scene.addedConnections[id] || scene.modifiedConnections?.[id]));
      if (!inScene) pushHistory(state);
      const conn = writableConnection(d, scene, id)?.connection;
      if (conn) Object.assign(conn, patch);
      touchDiagram(d);
    });
  },

  updateConnections: (
    ids: readonly string[],
    patch: ConnectionBatchPatch | ((connection: Readonly<Connection>) => ConnectionBatchPatch),
  ) => {
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d || ids.length === 0) return;
      const scene = resolveActiveVersion(d);
      const shown = resolveVersionSnapshot(d, d.activeVersionId ?? null).connections;
      const known = ids.filter((id) => shown[id]);
      if (known.length === 0) return;
      pushHistory(state, STRUCTURAL_MUTATION_MARKER);
      for (const id of known) {
        const conn = writableConnection(d, scene, id)?.connection;
        if (!conn) continue;
        Object.assign(conn, typeof patch === "function" ? patch(conn) : patch);
      }
      touchDiagram(d);
    });
  },

  /**
   * "Colour by technology": every connection of the active scene that has a technology and no
   * colour gets its technology's palette colour (`planTechnologyColors`), as one undo step.
   * Returns how many connections changed; nothing to colour leaves history untouched.
   */
  colorConnectionsByTechnology: (): number => {
    let changed = 0;
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d) return;
      const scene = resolveActiveVersion(d);
      const shown = resolveVersionSnapshot(d, d.activeVersionId ?? null).connections;
      const { assignments } = planTechnologyColors(Object.values(shown));
      const ids = Object.keys(assignments);
      if (ids.length === 0) return;
      pushHistory(state, STRUCTURAL_MUTATION_MARKER);
      for (const id of ids) {
        const conn = writableConnection(d, scene, id)?.connection;
        if (!conn) continue;
        conn.style = { ...(conn.style ?? {}), color: assignments[id]! };
        changed += 1;
      }
      touchDiagram(d);
    });
    return changed;
  },

  /**
   * Gives every connection of the active scene with this technology (`technologyKey`) one colour,
   * or takes their colour away (`null`), as one undo step. A malformed colour is refused. Returns
   * how many connections changed.
   */
  setTechnologyColor: (technology: string, color: string | null): number => {
    if (color !== null && !isHexColor(color)) return 0;
    const key = technologyKey(technology);
    if (!key) return 0;
    const next = color?.trim().toLowerCase() ?? null;
    let changed = 0;
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d) return;
      const scene = resolveActiveVersion(d);
      const shown = resolveVersionSnapshot(d, d.activeVersionId ?? null).connections;
      const ids = Object.values(shown)
        .filter((c) => technologyKey(c.technology) === key)
        .filter((c) => (c.style?.color?.trim().toLowerCase() ?? null) !== next)
        .map((c) => c.id);
      if (ids.length === 0) return;
      pushHistory(state, STRUCTURAL_MUTATION_MARKER);
      for (const id of ids) {
        const conn = writableConnection(d, scene, id)?.connection;
        if (!conn) continue;
        if (next) conn.style = { ...(conn.style ?? {}), color: next };
        else if (conn.style) {
          const { color: _dropped, ...rest } = conn.style;
          if (Object.keys(rest).length > 0) conn.style = rest;
          else delete conn.style;
        }
        changed += 1;
      }
      touchDiagram(d);
    });
    return changed;
  },

  /**
   * Turns a connection around — source and target trade places — as one undo step, with each
   * arrowhead staying on its node (the data flow is mirrored). Refused (and `false`) when the old
   * target cannot be a source or the old source cannot be a target.
   */
  swapConnectionDirection: (id: string): boolean => {
    let swapped = false;
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d) return;
      const scene = resolveActiveVersion(d);
      const existing =
        scene?.addedConnections[id] ??
        scene?.modifiedConnections?.[id] ??
        d.snapshot.connections[id];
      if (!existing) return;
      const components = { ...d.snapshot.components, ...(scene?.addedComponents ?? {}) };
      const newSourceType = components[existing.targetId]?.type;
      const newTargetType = components[existing.sourceId]?.type;
      if (newSourceType !== undefined && !canBeConnectionSource(newSourceType)) return;
      if (newTargetType !== undefined && !canBeConnectionTarget(newTargetType)) return;
      pushHistory(state, STRUCTURAL_MUTATION_MARKER);
      const conn = writableConnection(d, scene, id)?.connection;
      if (!conn) return;
      swapConnectionEndsKeepingArrows(conn, {
        components,
        connections: {},
        edgeLayouts: d.edgeLayouts,
      });
      swapped = true;
      touchDiagram(d);
    });
    return swapped;
  },

  removeConnection: (id: string) => {
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d) return;
      const scene = resolveActiveVersion(d);
      if (scene) {
        pushHistory(state, STRUCTURAL_MUTATION_MARKER);
        publishSewNotices(state, mutateRemoveConnectionInVersion(d, scene.id, id));
        touchDiagram(d);
        return;
      }
      pushHistory(state, STRUCTURAL_MUTATION_MARKER);
      delete d.snapshot.connections[id];
      repairFlowsAfterRemovingDiagramElements(d.snapshot.flows, new Set<string>(), new Set([id]));
      touchDiagram(d);
    });
  },
});
