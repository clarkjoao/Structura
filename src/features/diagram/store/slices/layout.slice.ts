import type { EdgeControlPoint } from "../../model/diagram.types";
import type { AppState } from "../store.types";
import { pushHistory } from "./history.slice";
import {
  alignBoxes,
  boxOf,
  distributeBoxes,
  parentOrigin,
  tidyBoxes,
  selectionRoots,
  type AlignBox,
  type AlignMode,
  type DistributeAxis,
  type TidyShape,
} from "../../utils/alignment";
import { reconcileAutoRefs } from "./components.slice";
import { STRUCTURAL_MUTATION_MARKER } from "../store.constants";
import type { AutoRefAssignment, LayoutEdgeEffects } from "../actions.types";
import { getActiveDiagram, touchDiagram } from "../helpers/get-active-diagram";
import {
  getActiveComponents,
  getActiveNodeLayouts,
  resolveActiveVersion,
  writableNodeLayout,
  resolveComponent,
  resolveNodeLayout,
} from "../helpers/version-helpers";
import { computeFitBounds } from "../../utils/fit-group-to-children";
import { DEFAULT_NODE_H, DEFAULT_NODE_W, panelTopInset } from "../../model/layout.constants";
import { isTextType } from "../../model/component-type-constants";
import {
  normalizeLayoutSettings,
  sameLayoutSettings,
  type DiagramLayoutSettings,
} from "../../model/layout-settings";
import type { DiagramDirection } from "../../model/diagram.types";

/**
 * Moves a selection's roots by the diagram-space positions `plan` returns, in the caller's single
 * `set()`. One checkpoint per gesture (never coalesced into the last edit), and the canvas is told
 * to drop its local copies, as an inspector write does.
 */
/** `value` kept within `[0, parentSize - size]`; unchanged when the parent has no known size. */
function clampInside(value: number, size: number, parentSize: number | undefined): number {
  if (parentSize === undefined) return value;
  return Math.max(0, Math.min(value, Math.max(0, parentSize - size)));
}

function applyBoxMoves(
  state: AppState,
  ids: readonly string[],
  plan: (boxes: AlignBox[]) => Map<string, { x: number; y: number }>,
): void {
  const d = getActiveDiagram(state);
  if (!d) return;
  const scene = resolveActiveVersion(d);
  const parentOf = (id: string) => resolveComponent(d, scene, id)?.parentId ?? null;
  const layoutOf = (id: string) => resolveNodeLayout(d, scene, id);
  const boxes: AlignBox[] = [];
  for (const id of selectionRoots(ids, parentOf)) {
    const layout = layoutOf(id);
    if (!layout) continue;
    boxes.push(
      boxOf(
        id,
        layout,
        parentOrigin(id, parentOf, layoutOf),
        resolveComponent(d, scene, id)?.locked,
      ),
    );
  }
  const moves = plan(boxes);
  if (moves.size === 0) return;
  pushHistory(state, STRUCTURAL_MUTATION_MARKER);
  for (const [id, abs] of moves) {
    const origin = parentOrigin(id, parentOf, layoutOf);
    const layout = writableNodeLayout(d, scene, id);
    if (!layout) continue;
    // A child is held inside its panel (`extent: "parent"`), as a drag holds it: aligning it to
    // something beyond the panel's edge takes it to the edge, never outside, so what is stored
    // is where it is drawn.
    const parentId = parentOf(id);
    const parentLayout = parentId ? layoutOf(parentId) : undefined;
    layout.x = clampInside(abs.x - origin.x, layout.width ?? DEFAULT_NODE_W, parentLayout?.width);
    layout.y = clampInside(abs.y - origin.y, layout.height ?? DEFAULT_NODE_H, parentLayout?.height);
  }
  state._lastLayoutWriteAt = (state._lastLayoutWriteAt ?? 0) + 1;
  touchDiagram(d);
}

export const layoutSlice = (set: (fn: (state: AppState) => void) => void, get: () => AppState) => ({
  updateNodeLayout: (
    elementId: string,
    position: { x: number; y: number },
    dimensions?: { width: number; height: number },
    /**
     * Panel / keyboard / LLM writes that move a node without going through the
     * pointer. Bumps `_lastLayoutWriteAt` so `useLocalNodes` drops its stale
     * local position. Drag commits must omit this — the local copy is the
     * truth there (see `useLocalNodes.layoutWrite.test.ts`).
     */
    options?: { syncCanvas?: boolean },
  ) => {
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d) return;
      // Inside a Version a base node's move is a layout override there (copy-on-write).
      const layout = writableNodeLayout(d, resolveActiveVersion(d), elementId);
      let wrote = false;
      if (layout) {
        layout.x = position.x;
        layout.y = position.y;
        if (dimensions) {
          layout.width = dimensions.width;
          layout.height = dimensions.height;
        }
        wrote = true;
      }
      // Inspector X/Y (and siblings) write the store while the canvas still
      // holds the pre-edit local position. Without the stamp, useLocalNodes
      // keeps the local copy and the node never moves on screen.
      if (wrote && options?.syncCanvas) {
        state._lastLayoutWriteAt = (state._lastLayoutWriteAt ?? 0) + 1;
      }
    });
  },

  /**
   * Write a whole batch of layouts in one mutation.
   *
   * React Flow re-measures through a ResizeObserver, so one store change can
   * hand the canvas a dimension change per node on screen. Writing those one
   * `updateNodeLayout` at a time meant one `set()` each, and every `set()` on
   * this store serialises the whole workspace for the persist middleware --
   * measured at 800 writes and 838 JSON.stringify calls for a single arrow-key
   * nudge on a 400-node diagram.
   *
   * No history: this syncs measured sizes, it is not an edit the user made.
   */
  batchUpdateNodeLayouts: (
    entries: Array<{
      elementId: string;
      position: { x: number; y: number };
      dimensions?: { width: number; height: number };
    }>,
  ) => {
    if (entries.length === 0) return;
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d) return;
      const scene = resolveActiveVersion(d);
      for (const { elementId, position, dimensions } of entries) {
        // A measurement lands where the node's layout lives; it never creates an override.
        const target = scene && scene.nodeLayouts[elementId] ? scene.nodeLayouts : d.nodeLayouts;
        const layout = target[elementId];
        if (!layout) continue;
        layout.x = position.x;
        layout.y = position.y;
        if (dimensions) {
          layout.width = dimensions.width;
          layout.height = dimensions.height;
        }
      }
    });
  },

  /**
   * Writes the viewport of `diagramId`, or of the active diagram when absent. A
   * write that lands after the user switched diagrams (the canvas defers it to
   * the end of a pan) must still reach the diagram that was panned, so the
   * canvas passes the id it captured. An unchanged viewport is not written:
   * every `set()` serialises the workspace for persistence.
   */
  updateViewport: (viewport: { x: number; y: number; zoom: number }, diagramId?: string) => {
    const current = get();
    const targetId = diagramId ?? current.activeDiagramId;
    const existing = targetId ? current.diagrams[targetId]?.viewport : undefined;
    if (
      !targetId ||
      !current.diagrams[targetId] ||
      (existing &&
        existing.x === viewport.x &&
        existing.y === viewport.y &&
        existing.zoom === viewport.zoom)
    ) {
      return;
    }
    set((state) => {
      const d = state.diagrams[targetId];
      if (!d) return;
      d.viewport = viewport;
    });
  },

  /**
   * Replace the full control-point list of an editable edge. Pass
   * `{ history: false }` while streaming a drag; the caller pushes a single
   * history checkpoint at gesture start so one drag collapses to one undo step.
   */
  setEdgeControlPoints: (
    diagramId: string,
    connectionId: string,
    points: EdgeControlPoint[],
    options?: { history?: boolean },
  ) => {
    set((state) => {
      const diagram = state.diagrams[diagramId];
      if (!diagram) return;
      if (options?.history !== false) pushHistory(state);
      const existing = diagram.edgeLayouts[connectionId];
      if (existing) {
        existing.points = points;
        existing.manual = true;
      } else {
        diagram.edgeLayouts[connectionId] = { points, manual: true };
      }
    });
  },

  addEdgeControlPoint: (
    diagramId: string,
    connectionId: string,
    point: EdgeControlPoint,
    index: number,
  ) => {
    set((state) => {
      const diagram = state.diagrams[diagramId];
      if (!diagram) return;
      pushHistory(state);
      const existing = diagram.edgeLayouts[connectionId];
      const points = existing?.points ? [...existing.points] : [];
      const safeIndex = Math.max(0, Math.min(points.length, index));
      points.splice(safeIndex, 0, point);
      if (existing) {
        existing.points = points;
        existing.manual = true;
      } else {
        diagram.edgeLayouts[connectionId] = { points, manual: true };
      }
    });
  },

  removeEdgeControlPoint: (diagramId: string, connectionId: string, pointId: string) => {
    set((state) => {
      const diagram = state.diagrams[diagramId];
      const existing = diagram?.edgeLayouts[connectionId];
      if (!diagram || !existing?.points) return;
      pushHistory(state);
      existing.points = existing.points.filter((p) => p.id !== pointId);
      existing.manual = true;
    });
  },

  resetEdgeControlPoints: (
    diagramId: string,
    connectionId: string,
    options?: { history?: boolean },
  ) => {
    set((state) => {
      const diagram = state.diagrams[diagramId];
      const existing = diagram?.edgeLayouts[connectionId];
      if (!diagram || !existing?.points?.length) return;
      if (options?.history !== false) pushHistory(state);
      delete existing.points;
      delete existing.manual;
      if (existing.labelOffset === undefined && existing.pathType === undefined) {
        delete diagram.edgeLayouts[connectionId];
      }
    });
  },

  setEdgeLabelOffset: (
    diagramId: string,
    connectionId: string,
    offset: number,
    options?: { history?: boolean },
  ) => {
    set((state) => {
      const diagram = state.diagrams[diagramId];
      if (!diagram) return;
      if (options?.history !== false) pushHistory(state);
      const safe = Math.max(0, Math.min(1, offset));
      const existing = diagram.edgeLayouts[connectionId];
      if (existing) {
        existing.labelOffset = safe;
      } else {
        diagram.edgeLayouts[connectionId] = { labelOffset: safe };
      }
    });
  },

  applyLayoutEdges: (diagramId: string, effects: LayoutEdgeEffects) => {
    set((state) => {
      const diagram = state.diagrams[diagramId];
      if (!diagram) return;

      // Before the slots change: the checkpoint is the state to come back to.
      if (effects.checkpoint) pushHistory(state);
      const active = getActiveDiagram(state);
      if (active && effects.handleOrders.length > 0) {
        const scene = resolveActiveVersion(active);
        let touched = false;
        for (const { componentId, side, connectionIds } of effects.handleOrders) {
          const comp =
            scene?.addedComponents[componentId] ?? active.snapshot.components[componentId];
          if (!comp) continue;
          if (!comp.handleOrder) comp.handleOrder = { incoming: [], outgoing: [] };
          comp.handleOrder[side] = connectionIds;
          touched = true;
        }
        if (touched) touchDiagram(active);
      }

      // The first reset that cleared something took the (coalescing) checkpoint.
      if (
        !effects.checkpoint &&
        effects.resetConnectionIds.some((id) => diagram.edgeLayouts[id]?.points?.length)
      ) {
        pushHistory(state);
      }
      for (const connectionId of effects.resetConnectionIds) {
        const existing = diagram.edgeLayouts[connectionId];
        if (!existing?.points?.length) continue;
        delete existing.points;
        delete existing.manual;
        if (existing.labelOffset === undefined && existing.pathType === undefined) {
          delete diagram.edgeLayouts[connectionId];
        }
      }

      for (const { connectionId, points, labelOffset } of effects.routes) {
        const existing = diagram.edgeLayouts[connectionId];
        if (existing) existing.points = points;
        else diagram.edgeLayouts[connectionId] = { points };
        if (labelOffset !== undefined) {
          diagram.edgeLayouts[connectionId]!.labelOffset = Math.max(0, Math.min(1, labelOffset));
        }
      }
    });
  },

  bringToFront: (elementId: string) => {
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d) return;
      pushHistory(state);
      const scene = resolveActiveVersion(d);
      if (scene && scene.addedComponents[elementId]) {
        const merged = { ...d.nodeLayouts, ...scene.nodeLayouts };
        const vals = Object.values(merged).map((nl) => nl.zIndex ?? 0);
        const maxZ = vals.length > 0 ? Math.max(...vals) : 0;
        const layout = resolveNodeLayout(d, scene, elementId);
        if (layout) layout.zIndex = maxZ + 1;
        return;
      }
      const vals = Object.values(d.nodeLayouts).map((nl) => nl.zIndex ?? 0);
      const maxZ = vals.length > 0 ? Math.max(...vals) : 0;
      const layout = d.nodeLayouts[elementId];
      if (layout) layout.zIndex = maxZ + 1;
    });
  },

  alignNodes: (ids: readonly string[], mode: AlignMode) => {
    set((state) => {
      applyBoxMoves(state, ids, (boxes) => alignBoxes(boxes, mode));
    });
  },

  tidyNodes: (ids: readonly string[], shape: TidyShape) => {
    set((state) => {
      applyBoxMoves(state, ids, (boxes) => tidyBoxes(boxes, shape));
    });
  },

  distributeNodes: (ids: readonly string[], axis: DistributeAxis) => {
    set((state) => {
      applyBoxMoves(state, ids, (boxes) => distributeBoxes(boxes, axis));
    });
  },

  /** The inspector's z-index field: an explicit stacking order, like `bringToFront` without the ranking. */
  setNodeZIndex: (elementId: string, zIndex: number) => {
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d) return;
      const scene = resolveActiveVersion(d);
      const layout =
        scene && scene.addedComponents[elementId]
          ? resolveNodeLayout(d, scene, elementId)
          : d.nodeLayouts[elementId];
      if (!layout) return;
      pushHistory(state);
      layout.zIndex = Math.round(zIndex);
    });
  },

  sendToBack: (elementId: string) => {
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d) return;
      pushHistory(state);
      const scene = resolveActiveVersion(d);
      if (scene && scene.addedComponents[elementId]) {
        const merged = { ...d.nodeLayouts, ...scene.nodeLayouts };
        const vals = Object.values(merged).map((nl) => nl.zIndex ?? 0);
        const minZ = vals.length > 0 ? Math.min(...vals) : 0;
        const layout = resolveNodeLayout(d, scene, elementId);
        if (layout) layout.zIndex = minZ - 1;
        return;
      }
      const vals = Object.values(d.nodeLayouts).map((nl) => nl.zIndex ?? 0);
      const minZ = vals.length > 0 ? Math.min(...vals) : 0;
      const layout = d.nodeLayouts[elementId];
      if (layout) layout.zIndex = minZ - 1;
    });
  },

  fitGroupToChildren: (panelId: string) => {
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d) return;

      const scene = resolveActiveVersion(d);
      const activeComponents = getActiveComponents(d, scene);
      const activeNodeLayouts = getActiveNodeLayouts(d, scene);
      const layouts = scene ? { ...d.nodeLayouts, ...activeNodeLayouts } : activeNodeLayouts;
      const components = scene
        ? { ...d.snapshot.components, ...activeComponents }
        : activeComponents;

      const panelComp = components[panelId];
      if (!panelComp) return;
      if ("collapsed" in panelComp && panelComp.collapsed) return;

      const childLayouts = Object.values(components)
        // Free text is a decoration; it does not size the group around it.
        .filter((c) => c.parentId === panelId && !isTextType(c.type))
        .map((c) => layouts[c.id])
        .filter(Boolean);

      if (childLayouts.length === 0) return;

      const bounds = computeFitBounds(childLayouts, panelTopInset(panelComp.description));
      if (!bounds) return;

      pushHistory(state);

      const dx = bounds.x;
      const dy = bounds.y;

      for (const comp of Object.values(components)) {
        if (comp.parentId !== panelId) continue;
        const layoutTarget = scene?.addedComponents[comp.id] ? activeNodeLayouts : d.nodeLayouts;
        const childLayout = layoutTarget[comp.id];
        if (childLayout) {
          childLayout.x -= dx;
          childLayout.y -= dy;
        }
      }

      const panelLayoutTarget = scene?.addedComponents[panelId] ? activeNodeLayouts : d.nodeLayouts;
      const panelLayout = panelLayoutTarget[panelId];
      if (!panelLayout) return;

      panelLayout.x += dx;
      panelLayout.y += dy;
      panelLayout.width = bounds.width;
      panelLayout.height = bounds.height;

      touchDiagram(d);
    });
  },

  /**
   * Writes a whole layout run in one mutation, so it is one undo step however
   * many nodes moved.
   *
   * That single `set()` is what makes the undo step single, and it is load-bearing:
   * `pushHistory` is called once, from inside it, before anything is written.
   *
   * Do not split this into one write per node. It would still *look* correct today,
   * because `pushHistory` coalesces pushes that land within `HISTORY_COALESCE_MS`
   * (1500 ms, see `history.slice.ts`) and every caller writes synchronously after
   * `await layout()` — so the extra checkpoints would be swallowed. That property is
   * temporal, not structural: add a debounce, an `await`, or any scheduling between
   * the writes and the run silently becomes one undo step per node, with no test
   * going red. `layout.slice.autolayout.test.ts` runs on frozen fake timers and so
   * cannot catch it either.
   *
   * `width`/`height` are optional and only set when the caller passes them: a
   * container has to be resized to hold what the layout put inside it, and
   * dropping that size is what used to leave children outside their own panel.
   * Nodes that size themselves from their content are simply passed without one.
   *
   * `options.layoutSettings`, when passed, is the setting the run was planned
   * with, written (normalised) in the same `set()` after the same checkpoint: a
   * density change and the arrangement it caused are one undo step. Omitted, the
   * stored settings are left alone.
   *
   * `options.history: false` pushes no checkpoint: the run joins the undo step of
   * the edit that caused it — the automatic mode's arrangement after an insert.
   *
   * `options.direction`, when passed, is the reading direction the run was laid
   * out on (ADR-0013): switching the axis and the arrangement it needs are one
   * undo step, like a settings change.
   */
  setLayoutSettings: (settings: DiagramLayoutSettings) => {
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d || sameLayoutSettings(d.layoutSettings, settings)) return;
      pushHistory(state, STRUCTURAL_MUTATION_MARKER);
      const normalized = normalizeLayoutSettings(settings);
      if (normalized) d.layoutSettings = normalized;
      else delete d.layoutSettings;
      touchDiagram(d);
    });
  },

  applyAutoLayout: (
    layouts: Array<{
      elementId: string;
      x: number;
      y: number;
      width?: number;
      height?: number;
    }>,
    autoRefs?: readonly AutoRefAssignment[],
    options?: {
      layoutSettings?: DiagramLayoutSettings;
      history?: boolean;
      direction?: DiagramDirection;
    },
  ) => {
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d || layouts.length === 0) return;

      const scene = resolveActiveVersion(d);
      // References the layout made or dissolved are a structural change: the
      // checkpoint must not be coalesced into an earlier one.
      const reconcilesRefs = autoRefs !== undefined && scene === null;
      // So is a settings change: coalesced into the last checkpoint, one undo
      // would skip past the setting the user just picked.
      const nextSettings = options?.layoutSettings;
      const changesSettings =
        nextSettings !== undefined && !sameLayoutSettings(d.layoutSettings, nextSettings);
      const nextDirection = options?.direction;
      const changesDirection =
        nextDirection !== undefined && nextDirection !== (d.direction ?? "LR");
      if (options?.history !== false) {
        pushHistory(
          state,
          reconcilesRefs || changesSettings || changesDirection
            ? STRUCTURAL_MUTATION_MARKER
            : undefined,
        );
      }
      if (changesDirection) {
        if (nextDirection === "TB") d.direction = "TB";
        else delete d.direction;
      }
      if (changesSettings) {
        const normalized = normalizeLayoutSettings(nextSettings);
        if (normalized) d.layoutSettings = normalized;
        else delete d.layoutSettings;
      }
      // Before the positions: a reference made here has no layout to move yet.
      if (reconcilesRefs) reconcileAutoRefs(d, autoRefs);

      // Tells the canvas's local node copy that these positions did not come
      // from the pointer, so its own are stale. Without it the store moved
      // every node and the picture did not change until a reload; see
      // `useLocalNodes.layoutWrite.test.ts`.
      state._lastLayoutWriteAt = (state._lastLayoutWriteAt ?? 0) + 1;

      for (const { elementId, x, y, width, height } of layouts) {
        const layout =
          scene && scene.nodeLayouts[elementId]
            ? scene.nodeLayouts[elementId]
            : d.nodeLayouts[elementId];
        if (!layout) continue;

        layout.x = x;
        layout.y = y;
        if (width !== undefined && height !== undefined) {
          layout.width = width;
          layout.height = height;
        }
      }

      touchDiagram(d);
    });
  },
});
