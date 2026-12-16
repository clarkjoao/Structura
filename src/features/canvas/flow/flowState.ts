import { refsOf } from "@/features/diagram/utils/shared";
import type { Component, Diagram, Flow, FlowOutlineRow, FlowStep } from "@/features/diagram";
import { ancestorsOf, visibleAncestorOf } from "../core/compactView";
import { OPACITY_FLOW_PLAYBACK_PARTICIPANT } from "../canvas.constants";
import {
  buildCallStack,
  buildFlowOutline,
  framesOpenAfter,
  getStepById,
  getFlowParticipants,
  getStepCount,
  isConditionStep,
  resolveVersionSnapshot,
} from "@/features/diagram/utils";

export interface FlowHighlight {
  activeNodeId: string | null;
  activeConnId: string | null;
  visitedNodeIds: Set<string>;
  participantNodeIds: Set<string>;
  participantConnIds: Set<string>;
  /**
   * The calls made and not yet answered at this point in the reading.
   *
   * The rail says who is waiting in words; this is the same fact on the
   * picture, so the chain of edges the reader is currently inside stays lit
   * while the rest of the flow recedes.
   */
  openFrameConnIds: Set<string>;
  /**
   * Drawn at full strength with the active step: the element drawn for it, the
   * containers it sits in, and — when that element is a container — everything
   * inside it, so a highlighted container's children do not dim each other.
   */
  litNodeIds: Set<string>;
}

/**
 * How the components of the diagram being read nest and which containers are
 * compact — what maps a step's element to the one actually drawn.
 */
export interface FlowVisibility {
  components: Record<string, Component>;
  compactIds: ReadonlySet<string>;
}

export interface CoverageInfo {
  nodeFlows: Map<string, string[]>;
  edgeFlows: Map<string, string[]>;
}

/**
 * The step numbers the canvas shows, and which elements a flow touches.
 *
 * The numbers are the derived labels — `1`, `3a`, `3a.2` — so a node the flow
 * visits inside a branch says so. They are not stored anywhere: this is built
 * from the graph on each render, during a recording and outside one alike.
 */
export interface FlowBadges {
  nodeLabels: Map<string, string[]>;
  edgeLabels: Map<string, string[]>;
  badgedNodeIds: Set<string>;
  badgedEdgeIds: Set<string>;
  lastNodeId: string | null;
  lastEdgeId: string | null;
  lastHandleId: string | null;
}

export const EMPTY_FLOW_HIGHLIGHT: FlowHighlight = {
  activeNodeId: null,
  activeConnId: null,
  visitedNodeIds: new Set(),
  participantNodeIds: new Set(),
  participantConnIds: new Set(),
  openFrameConnIds: new Set(),
  litNodeIds: new Set(),
};

function addFlowToMap(map: Map<string, string[]>, key: string, flowName: string): void {
  const arr = map.get(key) ?? [];
  if (!arr.includes(flowName)) arr.push(flowName);
  map.set(key, arr);
}

export function buildFlowHighlight(
  activeFlow: Flow,
  currentStepId: string,
  visitedStepIds: string[],
  visibility?: FlowVisibility,
): FlowHighlight {
  const step = getStepById(activeFlow, currentStepId);
  // A step on a child hidden in a compact container is shown on the container:
  // every id the highlight names is the one actually drawn.
  const drawn = (id: string) =>
    visibility ? visibleAncestorOf(id, visibility.components, visibility.compactIds) : id;
  const participants = getFlowParticipants(activeFlow);
  const participantNodeIds = new Set([...participants.componentIds].map(drawn));
  const participantConnIds = participants.connectionIds;

  const visitedNodeIds = new Set<string>();
  for (const vid of visitedStepIds) {
    const vs = activeFlow.steps[vid];
    if (vs?.componentId) visitedNodeIds.add(drawn(vs.componentId));
  }

  const activeNodeId = step?.componentId ? drawn(step.componentId) : null;
  const litNodeIds = new Set<string>();
  if (activeNodeId) {
    litNodeIds.add(activeNodeId);
    if (visibility) {
      for (const id of ancestorsOf(activeNodeId, visibility.components)) litNodeIds.add(id);
      for (const id of descendantsOf(activeNodeId, visibility.components)) litNodeIds.add(id);
      // A shared element is read with the references that stand for it.
      for (const id of refsOf(activeNodeId, visibility.components)) litNodeIds.add(id);
    }
  }

  const callStack = buildCallStack(activeFlow, buildFlowOutline(activeFlow));
  const openFrameConnIds = new Set<string>();
  for (const frameId of framesOpenAfter(callStack, currentStepId)) {
    const connectionId = callStack.frames.get(frameId)?.connectionId;
    if (connectionId) openFrameConnIds.add(connectionId);
  }

  return {
    activeNodeId,
    activeConnId: step?.connectionId ?? null,
    visitedNodeIds,
    participantNodeIds,
    participantConnIds,
    openFrameConnIds,
    litNodeIds,
  };
}

/** Everything nested under `id`, at any depth. */
function descendantsOf(id: string, components: Record<string, Component>): string[] {
  const children = new Map<string, string[]>();
  for (const component of Object.values(components)) {
    if (!component.parentId) continue;
    const list = children.get(component.parentId) ?? [];
    list.push(component.id);
    children.set(component.parentId, list);
  }
  const out: string[] = [];
  const stack = [...(children.get(id) ?? [])];
  const seen = new Set<string>([id]);
  while (stack.length > 0) {
    const next = stack.pop()!;
    if (seen.has(next)) continue;
    seen.add(next);
    out.push(next);
    stack.push(...(children.get(next) ?? []));
  }
  return out;
}

/**
 * How prominent a node is while a flow is being read.
 *
 * The step in hand is at full strength, the ones already walked stay legible,
 * the rest of the flow's participants recede, and everything the flow never
 * touches recedes further. Shared so the editor's canvas and the viewer's
 * agree on what a reading looks like — they used to be the same four numbers
 * written twice.
 */
export const FLOW_PLAYBACK_DIM_OPACITY = 0.25;
export const FLOW_PLAYBACK_VISITED_OPACITY = 0.85;

export function flowPlaybackOpacity(componentId: string, highlight: FlowHighlight): number {
  if (highlight.activeNodeId === componentId) return 1;
  if (highlight.litNodeIds.has(componentId)) return 1;
  if (highlight.visitedNodeIds.has(componentId)) return FLOW_PLAYBACK_VISITED_OPACITY;
  if (highlight.participantNodeIds.has(componentId)) return OPACITY_FLOW_PLAYBACK_PARTICIPANT;
  return FLOW_PLAYBACK_DIM_OPACITY;
}

export function buildCoverage(flows: Flow[]): CoverageInfo {
  const nodeFlows = new Map<string, string[]>();
  const edgeFlows = new Map<string, string[]>();

  for (const flow of flows) {
    const { componentIds, connectionIds } = getFlowParticipants(flow);
    for (const cid of componentIds) addFlowToMap(nodeFlows, cid, flow.name);
    for (const eid of connectionIds) addFlowToMap(edgeFlows, eid, flow.name);
  }

  return { nodeFlows, edgeFlows };
}

/**
 * Badges for a run of rows, in reading order. `rows` is what the script panel
 * shows — the whole flow, or just the branch being recorded — so the canvas and
 * the panel always agree on which steps are on screen.
 */
export function buildFlowBadges(flow: Flow, rows: readonly FlowOutlineRow[]): FlowBadges {
  const nodeLabels = new Map<string, string[]>();
  const edgeLabels = new Map<string, string[]>();
  const badgedNodeIds = new Set<string>();
  const badgedEdgeIds = new Set<string>();

  const push = (map: Map<string, string[]>, key: string, label: string) => {
    const labels = map.get(key);
    if (labels) labels.push(label);
    else map.set(key, [label]);
  };

  let lastStep: FlowStep | undefined;
  for (const row of rows) {
    const step = flow.steps[row.stepId];
    if (!step) continue;
    lastStep = step;
    if (step.componentId) {
      badgedNodeIds.add(step.componentId);
      push(nodeLabels, step.componentId, row.label);
    }
    if (step.connectionId) {
      badgedEdgeIds.add(step.connectionId);
      push(edgeLabels, step.connectionId, row.label);
    }
  }

  return {
    nodeLabels,
    edgeLabels,
    badgedNodeIds,
    badgedEdgeIds,
    lastNodeId: lastStep?.componentId ?? null,
    lastEdgeId: lastStep?.connectionId ?? null,
    lastHandleId: lastStep?.handleId ?? null,
  };
}

export interface FlowProgress {
  /** Steps walked so far, counting the one on screen. */
  position: number;
  /** How long this reading will be if it runs on from here. */
  pathTotal: number;
  /** A choice still lies ahead, so `pathTotal` is a floor rather than the answer. */
  openEnded: boolean;
  /** Every step the script holds, whichever way a reading goes. */
  flowTotal: number;
}

/**
 * The shortest number of steps still ahead, and whether a branch point is
 * among them.
 *
 * Shortest, because this counts the *reading* and a reading has one cursor: at
 * an `alt` nobody knows yet which way it will go, and at a `par` it will still
 * only walk one thread even though every one of them happens. Both make the
 * number a floor, for different reasons, and `openEnded` says so either way —
 * how much more the script holds is `flowTotal`, which sits beside it.
 *
 * Successors are followed breadth-first through the graph with the path so far
 * guarding against a cycle.
 */
function stepsAhead(flow: Flow, fromId: string): { count: number; hasChoice: boolean } {
  const memo = new Map<string, number>();
  let hasChoice = false;

  const walk = (id: string, onPath: Set<string>): number => {
    if (onPath.has(id)) return Number.POSITIVE_INFINITY;
    const cached = memo.get(id);
    if (cached !== undefined) return cached;

    const step = flow.steps[id];
    if (!step) return 0;
    if (isConditionStep(step)) hasChoice = true;

    const successors = step.branches?.length
      ? step.branches.map((branch) => branch.nextId)
      : step.next
        ? [step.next]
        : [];

    let best = 0;
    if (successors.length > 0) {
      onPath.add(id);
      best = Number.POSITIVE_INFINITY;
      for (const nextId of successors) {
        const ahead = walk(nextId, onPath);
        if (ahead + 1 < best) best = ahead + 1;
      }
      onPath.delete(id);
      if (!Number.isFinite(best)) best = 0;
    }

    memo.set(id, best);
    return best;
  };

  return { count: walk(fromId, new Set<string>()), hasChoice };
}

/**
 * Where the reader is, counted along the path they actually walked.
 *
 * The denominator used to be every step the script holds, so a reading that
 * took a branch ended short of it — "4 / 5", as if a step had been skipped —
 * and could even overshoot on the way, because the numerator was the step's
 * position in a depth-first listing rather than in the reading. Both numbers
 * now describe the path; the script's own total goes alongside, and in a flow
 * with no branches the two are the same number and nothing looks different.
 */
export function describeFlowProgress(
  flow: Flow,
  currentStepId: string | null,
  history: readonly string[],
): FlowProgress {
  const flowTotal = getStepCount(flow);
  if (!currentStepId || !flow.steps[currentStepId]) {
    return { position: 0, pathTotal: flowTotal, openEnded: false, flowTotal };
  }
  const position = history.length + 1;
  const { count, hasChoice } = stepsAhead(flow, currentStepId);
  return { position, pathTotal: position + count, openEnded: hasChoice, flowTotal };
}

/**
 * Why the canvas has nothing to light up for the step being read.
 *
 * A scene *hides* base elements rather than deleting them, so a reading that
 * reaches a step whose node the scene took out of view sees the same blank
 * canvas it would see for a node that was actually deleted. Only the reading
 * changes here: nothing decides anything about the scene, it just says which
 * of the two happened.
 */
export type StepElementState =
  | { kind: "present" }
  | { kind: "hidden"; versionName: string }
  | { kind: "elsewhere"; versionName: string }
  | { kind: "gone" };

export function describeStepElement(
  step: FlowStep | null,
  diagram: Diagram | null,
): StepElementState {
  if (!step || !diagram) return { kind: "present" };
  const componentId = step.componentId;
  const connectionId = step.connectionId;
  const id = componentId ?? connectionId;
  if (!id) return { kind: "present" };

  const view = resolveVersionSnapshot(diagram, diagram.activeVersionId ?? null);
  const inView = componentId ? view.components[componentId] : view.connections[connectionId!];
  if (inView) return { kind: "present" };

  const base = diagram.snapshot;
  const inBase = componentId ? base.components[componentId] : base.connections[connectionId!];
  if (inBase) {
    const active = diagram.activeVersionId
      ? diagram.versions?.[diagram.activeVersionId]
      : undefined;
    return active ? { kind: "hidden", versionName: active.name } : { kind: "present" };
  }

  for (const scene of Object.values(diagram.versions ?? {})) {
    const owned = componentId
      ? scene.addedComponents[componentId]
      : scene.addedConnections[connectionId!];
    if (owned) return { kind: "elsewhere", versionName: scene.name };
  }

  return { kind: "gone" };
}
