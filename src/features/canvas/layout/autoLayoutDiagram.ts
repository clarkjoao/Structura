import type { Component } from "@/features/diagram/model/component.types";
import type { Connection } from "@/features/diagram/model/connection.types";
import type { NodeLayout } from "@/features/diagram/model/layout.types";
import type { AutoRefAssignment } from "@/features/diagram/store/actions.types";
import { useDiagramStore, type DiagramStore } from "@/features/diagram";
import { fitContainersToChildren, toAppliedLayouts, type AppliedLayout } from "./applyLayout";
import { applyLayoutResultEdges } from "./applyLayoutResult";
import { chooseAutoRefs, splitGraph, type AutoRefGroup, type AutoRefPlanOptions } from "./autoRefs";
import { autoRefOptionsFor, withoutAutoRefs } from "./autoRefsFromDiagram";
import type { LayoutGraph, LayoutResult } from "./contract";
import { fitToContentIds, fromDiagram, resizableIds } from "./fromDiagram";
import { layoutWithSettings } from "./layoutEngine";
import {
  REF_FORWARD_COLUMNS,
  keepsManualRoutes,
  referenceRules,
  type DiagramLayoutSettings,
} from "@/features/diagram/model/layout-settings";
import { apiGroupRowLayouts } from "./apiGroupRows";
import { heldIds, holdInPlace, withoutStaleRoutes } from "./holdInPlace";
import { keptManualRoutes } from "./keepManualRoutes";
import { planRuleRefs, type RuleRefStats } from "./ruleRefs";
import { withSourcesFirst } from "./sourcesFirst";
import type { DiagramDirection } from "@/features/diagram/model/diagram.types";
import { isTopToBottom, transposeGraph, transposeResult } from "./axis";
import { isArrangeBlockedInSession } from "./sessionArrangeGuard";
import { useCollabStore } from "@/features/collaboration/store/collab.store";
import { handleSpecFor } from "../nodes/node-types/registry";

/**
 * The whole-diagram auto-layout, in one place.
 *
 * Cmd/Ctrl+Shift+L, the assistant's AUTO_LAYOUT tool and a freshly generated
 * diagram all run this, so a diagram reads the same whichever way it was laid
 * out — and the viewer, which draws what was saved, shows exactly that.
 *
 *   1. automatic references from the last run are folded back into their
 *      originals (what the last run drew is not an input to the next one);
 *   2. `fromDiagram` builds the graph, edge labels included, and every element
 *      no connection enters starts its container's reading (`sourcesFirst.ts`);
 *   3. references are made the way the settings ask (`referenceRules`): by
 *      reading rules (`ruleRefs.ts`, the default), where they measurably read
 *      better (`chooseAutoRefs`), or not at all;
 *   4. every container is wrapped the way "Fit to content" leaves it.
 *
 * Planning is pure; `applyDiagramAutoLayout` writes the plan to the store.
 */

export interface DiagramAutoLayoutInput {
  components: Record<string, Component>;
  connections: readonly Connection[];
  nodeLayouts: Record<string, NodeLayout>;
  /** Sizes React Flow measured; absent offline (generation, seeds). */
  measured?: ReadonlyMap<string, { width: number; height: number }>;
  /**
   * What the cards on the canvas hold without their stored floor (`naturalCardSizes`): used for
   * the layout and written back as the cards' size, so a height stored too tall does not stay.
   */
  natural?: ReadonlyMap<string, { width: number; height: number }>;
  /**
   * Whether references may be made or dissolved. Off in a scene, which adds and
   * removes elements through its own diff and is laid out as it is.
   */
  autoRefs: boolean;
  /**
   * Where the layout's origin lands on the canvas. The button lays out at the
   * origin and then fits the view; generation places the result where the
   * user is looking.
   */
  offset?: { x: number; y: number };
  /**
   * The diagram's layout settings (density, gaps). Absent runs the tuned
   * spacing unchanged. References are chosen under the same spacing, so the
   * choice is measured against the layout that will be drawn.
   */
  settings?: DiagramLayoutSettings;
  /**
   * The axis to lay out along (ADR-0013). Absent is left-to-right. A
   * top-to-bottom plan runs the whole left-to-right pipeline — references
   * included — on the mirrored graph (`axis.ts`).
   */
  direction?: DiagramDirection;
}

export interface DiagramAutoLayoutPlan {
  graph: LayoutGraph;
  result: LayoutResult;
  groups: AutoRefGroup[];
  /** Positions, with container sizes, ready for `applyAutoLayout`. */
  layouts: AppliedLayout[];
  /** The references to reconcile; `undefined` leaves references alone. */
  autoRefs: AutoRefAssignment[] | undefined;
  /** What the reading rules found, when references were made by them. */
  ruleRefStats?: RuleRefStats;
  offset: { x: number; y: number };
  /** The settings the plan was made with, for the caller that writes them. */
  settings: DiagramLayoutSettings | undefined;
  /** The axis the plan was laid out on; its edges are written on the same one. */
  direction: DiagramDirection;
}

export async function planDiagramAutoLayout(
  input: DiagramAutoLayoutInput,
): Promise<DiagramAutoLayoutPlan> {
  const { components, connections, nodeLayouts, measured } = input;
  const offset = input.offset ?? { x: 0, y: 0 };
  const planned = input.autoRefs
    ? withoutAutoRefs(components, connections)
    : { components, connections: [...connections] };
  const baseGraph = withSourcesFirst(
    fromDiagram(planned.components, planned.connections, nodeLayouts, {
      ...(measured ? { measured } : {}),
      ...(input.natural ? { natural: input.natural } : {}),
      handleSpecFor,
    }),
  );

  const direction = input.direction ?? "LR";
  const mirrored = isTopToBottom(direction);
  const run = layoutWithSettings(input.settings);
  const laidOut = mirrored ? transposeGraph(baseGraph) : baseGraph;
  const chosen = input.autoRefs
    ? await chooseRefs(laidOut, autoRefOptionsFor(components), run, input.settings)
    : { graph: laidOut, result: await run(laidOut), groups: [] };
  const { groups } = chosen;
  const graph = mirrored ? transposeGraph(chosen.graph) : chosen.graph;
  const result = mirrored ? transposeResult(chosen.result) : chosen.result;

  // What is locked stays where it is; the rest is arranged around it (`holdInPlace.ts`).
  const held = heldIds(components, graph);
  const arranged = toAppliedLayouts(graph, result, resizableIds(graph, components), offset);
  const holding =
    held.size > 0
      ? holdInPlace({ graph, applied: arranged, stored: nodeLayouts, held })
      : { applied: arranged, moved: new Set<string>() };
  const fitIds = new Set([...fitToContentIds(graph, components)].filter((id) => !held.has(id)));

  const layouts = [
    ...fitContainersToChildren(holding.applied, graph, fitIds),
    // Not in the graph: the group packs its endpoints, and arranging keeps them on their rows.
    ...apiGroupRowLayouts(components, nodeLayouts),
  ].map((layout) => {
    const size = input.natural?.get(layout.elementId);
    return size && layout.width === undefined ? { ...layout, ...size } : layout;
  });

  return {
    graph,
    // Routes drawn for places a held element or what slid off it no longer has are dropped.
    result: withoutStaleRoutes(graph, result, holding.moved),
    groups,
    layouts,
    offset,
    settings: input.settings,
    direction,
    ...(chosen.ruleRefStats && { ruleRefStats: chosen.ruleRefStats }),
    autoRefs: input.autoRefs
      ? groups.map(({ refId, originalId, parentId, sourceIds }) => ({
          refId,
          originalId,
          parentId,
          sourceIds,
        }))
      : undefined,
  };
}

interface ChosenRefs {
  graph: LayoutGraph;
  result: LayoutResult;
  groups: AutoRefGroup[];
  ruleRefStats?: RuleRefStats;
}

/** Lays `graph` out with the references the settings' mode makes (`referenceRules`). */
async function chooseRefs(
  graph: LayoutGraph,
  options: AutoRefPlanOptions,
  run: (graph: LayoutGraph) => Promise<LayoutResult>,
  settings: DiagramLayoutSettings | undefined,
): Promise<ChosenRefs> {
  const rules = referenceRules(settings);
  if (rules.mode === "auto") return chooseAutoRefs(graph, options, run);
  const result = await run(graph);
  if (rules.mode === "off") return { graph, result, groups: [] };

  // The rules read the layout without references; the one applied is laid out with them.
  const plan = planRuleRefs(graph, result, options, {
    neighborColumns: rules.neighborColumns,
    minKeep: rules.minKeep,
    ...(rules.forward && { forwardColumns: REF_FORWARD_COLUMNS }),
  });
  if (plan.groups.length === 0) return { graph, result, groups: [], ruleRefStats: plan.stats };
  const split = splitGraph(graph, plan.groups, options.refSize);
  return {
    graph: split,
    result: await run(split),
    groups: plan.groups,
    ruleRefStats: plan.stats,
  };
}

/**
 * The hand-drawn routes the plan would leave alone: both of their ends (and containers) stay
 * where they are. Asked before applying, so a caller can say what will be redrawn.
 */
export function predictKeptRoutes(
  plan: DiagramAutoLayoutPlan,
  before: DiagramStore["diagrams"][string] | undefined,
  keepManual = true,
): ReadonlySet<string> {
  if (!before || !keepManual || !keepsManualRoutes(plan.settings)) return new Set<string>();
  return keptManualRoutes({
    connections: Object.values(before.snapshot.connections),
    edgeLayouts: before.edgeLayouts,
    components: before.snapshot.components,
    nodeLayouts: before.nodeLayouts,
    layouts: plan.layouts,
    within: new Set(plan.graph.edges.map((edge) => edge.id)),
  });
}

/**
 * Writes a plan to the active diagram: positions and references as one undo
 * step, then ELK's handle order and corridors. Returns how many hand-drawn routes it kept.
 *
 * `writeSettings` stores the settings the plan was made with in that same step
 * — what a settings change from the Arrange menu does — and `writeDirection`
 * the axis it was laid out on (switching direction). Omitted, the diagram's
 * stored settings and direction are left as they are. `store` is the app's
 * unless given: the embed preview arranges in a throwaway one.
 */
export function applyDiagramAutoLayout(
  plan: DiagramAutoLayoutPlan,
  diagramId: string,
  {
    writeSettings = false,
    writeDirection = false,
    keepManual = true,
    store = useDiagramStore,
  }: {
    writeSettings?: boolean;
    writeDirection?: boolean;
    /**
     * Leave the routes the author drew by hand where both ends stay put. Off for "Rearrange
     * everything", which redraws every route. Whether the setting allows it is decided here too:
     * the settings the plan was made with win over the stored ones.
     */
    keepManual?: boolean;
    store?: { getState: () => DiagramStore };
  } = {},
): number {
  const before = store.getState().diagrams[diagramId];
  // Decided before the positions are written: it compares them with where things are now.
  const candidates = predictKeptRoutes(plan, before, keepManual);

  store.getState().applyAutoLayout(plan.layouts, plan.autoRefs, {
    ...(writeSettings && { layoutSettings: plan.settings ?? {} }),
    ...(writeDirection && { direction: plan.direction }),
  });
  // A reference the arrangement made or dissolved cleared the path of the edge it touched.
  const after = store.getState().diagrams[diagramId];
  const keepConnectionIds = new Set(
    [...candidates].filter((id) => after?.edgeLayouts[id]?.points?.length),
  );
  applyLayoutResultEdges(plan.graph, plan.result, diagramId, {
    waypointOffset: plan.offset,
    direction: plan.direction,
    store,
    ...(keepConnectionIds.size > 0 && { keepConnectionIds }),
  });
  return keepConnectionIds.size;
}

/**
 * Plans and applies the auto-layout on the active diagram as stored, the way
 * the assistant and generation run it: no measured sizes, references unless a
 * scene is active. Returns the plan, or `null` when there is nothing to lay out
 * or when a live session keeps a diagram this large from being re-arranged
 * (`sessionArrangeGuard.ts`).
 */
export async function autoLayoutActiveDiagram(
  options: Pick<DiagramAutoLayoutInput, "offset"> & {
    /**
     * Lay out along this axis and store it as the diagram's, in the same step —
     * a generation that is the whole diagram and asks for its own direction.
     */
    direction?: DiagramDirection;
  } = {},
): Promise<DiagramAutoLayoutPlan | null> {
  const state = useDiagramStore.getState();
  const diagramId = state.activeDiagramId;
  const diagram = diagramId ? state.diagrams[diagramId] : undefined;
  if (!diagramId || !diagram) return null;

  // The assistant's layout follows the same rule as the button in a live session.
  const inSession = useCollabStore.getState().session !== null;
  if (isArrangeBlockedInSession(diagram.snapshot.components, inSession)) return null;

  const inScene = !!diagram.activeVersionId && !!diagram.versions?.[diagram.activeVersionId];
  const plan = await planDiagramAutoLayout({
    components: diagram.snapshot.components,
    connections: Object.values(diagram.snapshot.connections),
    nodeLayouts: diagram.nodeLayouts,
    autoRefs: !inScene,
    ...(diagram.layoutSettings ? { settings: diagram.layoutSettings } : {}),
    direction: options.direction ?? diagram.direction ?? "LR",
    ...(options.offset ? { offset: options.offset } : {}),
  });
  if (plan.result.boxes.size === 0) return null;

  applyDiagramAutoLayout(plan, diagramId, { writeDirection: options.direction !== undefined });
  return plan;
}
