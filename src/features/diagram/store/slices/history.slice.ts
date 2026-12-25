import { current, isDraft, type Draft } from "immer";
import type { AppState, DiagramSnapshot } from "../store.types";
import type { Diagram } from "../../model/diagram.types";
import { swapServiceRegistry, type ServiceRegistryEntries } from "../helpers/service-sync";
import {
  HISTORY_COALESCE_MS,
  MAX_HISTORY_STEPS,
  STRUCTURAL_MUTATION_MARKER,
  UNDO_REDO_COOLDOWN_MS,
} from "../store.constants";
import type { HistoryMutationKind } from "../store.constants";
import { getActiveDiagram } from "../helpers/get-active-diagram";

export type { HistoryMutationKind } from "../store.constants";

/** Convert a draft or plain value to its plain snapshot. O(1) — Immer structural sharing. */
function toPlain<T>(v: T): T {
  return isDraft(v) ? current(v as Draft<T>) : v;
}

/**
 * A checkpoint that is always taken, whatever just happened.
 *
 * For an explicit boundary — the start of an editing session — rather than an
 * edit: the cooldown and the coalescing window exist to stop *edits* from
 * piling up checkpoints, and a boundary that skipped itself because the user
 * had just pressed Ctrl+Z would leave that session with nothing to go back to.
 *
 * Returns whether a checkpoint was recorded, so a caller can find it again.
 */
export function pushHistoryCheckpoint(
  state: AppState,
  diagram?: Diagram,
  /** Registry entries as they stand before this action changes them, so undo can restore them. */
  services?: ServiceRegistryEntries,
): boolean {
  const d = diagram ?? getActiveDiagram(state);
  if (!d) return false;
  state.past.push({
    diagramId: d.id,
    timestamp: Date.now(),
    snapshot: toPlain(d.snapshot),
    nodeLayouts: toPlain(d.nodeLayouts),
    edgeLayouts: toPlain(d.edgeLayouts),
    versions: toPlain(d.versions),
    ...(d.layoutSettings && { layoutSettings: toPlain(d.layoutSettings) }),
    ...(d.direction && { direction: d.direction }),
    ...(d.kindMode && { kindMode: d.kindMode }),
    ...(d.kindData && { kindData: toPlain(d.kindData) }),
    ...(services && { services }),
  });
  if (state.past.length > MAX_HISTORY_STEPS) state.past.shift();
  state.future = [];
  return true;
}

/** Snapshot clone for undo — O(n) per checkpoint; coalescing limits frequency (see HISTORY_COALESCE_MS). */
export function pushHistory(
  state: AppState,
  mutationType: HistoryMutationKind = "soft",
  /** The diagram being changed, when it is not the active one (a plugin keeping several in sync). */
  diagram?: Diagram,
): void {
  const d = diagram ?? getActiveDiagram(state);
  if (!d) return;
  if (Date.now() - state._lastUndoRedoTimestamp < UNDO_REDO_COOLDOWN_MS) return;
  if (mutationType !== STRUCTURAL_MUTATION_MARKER) {
    const last = state.past[state.past.length - 1];
    if (last?.diagramId === d.id && Date.now() - last.timestamp < HISTORY_COALESCE_MS) return;
  }
  pushHistoryCheckpoint(state, d);
}

/**
 * A checkpoint for an edit to the service registry (`updateService`), which fires per field and
 * so folds into the previous checkpoint of the open diagram inside the coalescing window, as a
 * diagram edit does. Folding keeps the earliest saved value of each service, so one undo goes
 * back to before the whole burst. Outside the window it opens a checkpoint of its own.
 */
export function pushServiceHistory(state: AppState, services: ServiceRegistryEntries): void {
  const d = getActiveDiagram(state);
  if (!d) return;
  const last = state.past[state.past.length - 1];
  if (last?.diagramId === d.id && Date.now() - last.timestamp < HISTORY_COALESCE_MS) {
    last.services = { ...services, ...last.services };
    return;
  }
  pushHistoryCheckpoint(state, d, services);
}

export const historySlice = (
  set: (fn: (state: AppState) => void) => void,
  _get: () => AppState,
) => ({
  undo: () => {
    set((state) => {
      const activeId = state.activeDiagramId;
      if (!activeId) return;

      /** Linear scan for last entry for the active diagram (past is global, bounded by MAX_HISTORY_STEPS). */
      let entryIndex = -1;
      for (let i = state.past.length - 1; i >= 0; i--) {
        if (state.past[i].diagramId === activeId) {
          entryIndex = i;
          break;
        }
      }
      if (entryIndex === -1) return;

      const entry = state.past[entryIndex];
      if (!entry) return;
      const d = state.diagrams[activeId];
      if (!d) return;

      // Capture current state before mutating — no structuredClone needed.
      const currentSnapshot = d.snapshot;
      const currentNodeLayouts = d.nodeLayouts;
      const currentEdgeLayouts = d.edgeLayouts;
      const currentScenes = d.versions;
      const currentLayoutSettings = d.layoutSettings;
      const currentDirection = d.direction;
      const currentKindMode = d.kindMode;
      const currentKindData = d.kindData;

      state.past.splice(entryIndex, 1);
      // The registry is workspace-wide: put back what the checkpoint saved of it, and keep
      // what it replaced for the redo side.
      const swappedServices = entry.services
        ? swapServiceRegistry(state, entry.services, activeId)
        : undefined;
      state.future.push({
        diagramId: d.id,
        snapshot: currentSnapshot,
        nodeLayouts: currentNodeLayouts,
        edgeLayouts: currentEdgeLayouts,
        versions: currentScenes,
        ...(currentLayoutSettings && { layoutSettings: currentLayoutSettings }),
        ...(currentDirection && { direction: currentDirection }),
        ...(currentKindMode && { kindMode: currentKindMode }),
        ...(currentKindData && { kindData: currentKindData }),
        ...(swappedServices && { services: swappedServices }),
        timestamp: Date.now(),
      } as DiagramSnapshot);
      d.snapshot = entry.snapshot;
      d.nodeLayouts = entry.nodeLayouts;
      d.edgeLayouts = entry.edgeLayouts;
      d.versions = entry.versions;
      if (entry.layoutSettings) d.layoutSettings = entry.layoutSettings;
      else delete d.layoutSettings;
      if (entry.direction) d.direction = entry.direction;
      else delete d.direction;
      // Only a kind diagram's mode and data are checkpointed; a freehand diagram has neither.
      if (d.kind !== undefined) {
        if (entry.kindMode) d.kindMode = entry.kindMode;
        else delete d.kindMode;
        if (entry.kindData) d.kindData = entry.kindData;
        else delete d.kindData;
      }
      state._lastUndoRedoAt = (state._lastUndoRedoAt ?? 0) + 1;
      state._lastUndoRedoTimestamp = Date.now();
    });
  },

  redo: () => {
    set((state) => {
      const activeId = state.activeDiagramId;
      if (!activeId) return;

      let entryIndex = -1;
      for (let i = state.future.length - 1; i >= 0; i--) {
        if (state.future[i].diagramId === activeId) {
          entryIndex = i;
          break;
        }
      }
      if (entryIndex === -1) return;

      const entry = state.future[entryIndex];
      if (!entry) return;
      const d = state.diagrams[activeId];
      if (!d) return;

      // Capture current state before mutating — no structuredClone needed.
      const currentSnapshot = d.snapshot;
      const currentNodeLayouts = d.nodeLayouts;
      const currentEdgeLayouts = d.edgeLayouts;
      const currentScenes = d.versions;
      const currentLayoutSettings = d.layoutSettings;
      const currentDirection = d.direction;
      const currentKindMode = d.kindMode;
      const currentKindData = d.kindData;

      state.future.splice(entryIndex, 1);
      const swappedServices = entry.services
        ? swapServiceRegistry(state, entry.services, activeId)
        : undefined;
      state.past.push({
        diagramId: d.id,
        snapshot: currentSnapshot,
        nodeLayouts: currentNodeLayouts,
        edgeLayouts: currentEdgeLayouts,
        versions: currentScenes,
        ...(currentLayoutSettings && { layoutSettings: currentLayoutSettings }),
        ...(currentDirection && { direction: currentDirection }),
        ...(currentKindMode && { kindMode: currentKindMode }),
        ...(currentKindData && { kindData: currentKindData }),
        ...(swappedServices && { services: swappedServices }),
        timestamp: Date.now(),
      } as DiagramSnapshot);
      d.snapshot = entry.snapshot;
      d.nodeLayouts = entry.nodeLayouts;
      d.edgeLayouts = entry.edgeLayouts;
      d.versions = entry.versions;
      if (entry.layoutSettings) d.layoutSettings = entry.layoutSettings;
      else delete d.layoutSettings;
      if (entry.direction) d.direction = entry.direction;
      else delete d.direction;
      // Only a kind diagram's mode and data are checkpointed; a freehand diagram has neither.
      if (d.kind !== undefined) {
        if (entry.kindMode) d.kindMode = entry.kindMode;
        else delete d.kindMode;
        if (entry.kindData) d.kindData = entry.kindData;
        else delete d.kindData;
      }
      state._lastUndoRedoAt = (state._lastUndoRedoAt ?? 0) + 1;
      state._lastUndoRedoTimestamp = Date.now();
    });
  },

  /**
   * Open a structural undo checkpoint imperatively, outside of any mutating
   * action. Lets non-React callers (e.g. the LLM store) integrate with undo
   * without reaching into `pushHistory`/`STRUCTURAL_MUTATION_MARKER` directly.
   */
  pushHistoryBoundary: () => {
    set((state) => {
      pushHistory(state, STRUCTURAL_MUTATION_MARKER);
    });
  },
});
