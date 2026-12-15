import type { DiagramModel } from "@/features/diagram/model/diagram.types";
import type { Connection } from "@/features/diagram/model/connection.types";
import type { Flow, FlowStep } from "@/features/diagram/model/flow.types";
import type { KindEdit } from "@/features/diagram/model/kind-edit.types";
import { stepsToMermaid } from "@/features/diagram/utils/flow-mermaid";
import { crossAxisSides } from "@/features/diagram/model/connection-sides";
import type { KindContext } from "../kind.types";
import {
  GUIDED_LANE_ORDER_KEY,
  guidedLaneOrder,
  isGuidedDecision,
  readGuided,
  type GuidedReading,
} from "./guided.model";
import { guidedPhases } from "./guided.phases";

/** The kind data key holding the derived flow's id. */
const GUIDED_FLOW_ID_KEY = "flowId";

/** The kind data key holding each phase's derived flow id, by the phase's start step. */
const GUIDED_PHASE_FLOWS_KEY = "phaseFlowIds";

/** The phases' derived flows: their ids by start step (spec guided-journey-sharing). */
export function guidedPhaseFlowIds(
  diagram: Pick<DiagramModel, "kindData">,
): Record<string, string> {
  const value = diagram.kindData?.[GUIDED_PHASE_FLOWS_KEY];
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

/** The derived flow's id, when the kind data names one. */
export function guidedFlowId(diagram: Pick<DiagramModel, "kindData">): string | undefined {
  const value = diagram.kindData?.[GUIDED_FLOW_ID_KEY];
  return typeof value === "string" ? value : undefined;
}

/** Topology fields, rewritten on every derivation; everything else on a step is content. */
type Topology = "id" | "type" | "next" | "branches" | "componentId" | "connectionId";

function content(step: FlowStep | undefined): Omit<FlowStep, Topology> {
  if (!step) return {};
  const {
    id: _id,
    type: _type,
    next: _next,
    branches: _branches,
    componentId: _component,
    connectionId: _connection,
    ...rest
  } = step;
  return rest;
}

/**
 * The flow a guided diagram's steps already are (spec guided-flow-derivation).
 *
 * Walks from the start step along the connections, depth first in exit order.
 * It reads the way a recording does: a step at each journey step, and between
 * two of them a step on the connection travelled, so playing it back lights
 * the line as well as the boxes.
 * A connection back to a step on the current path (a retry) stays on the
 * canvas but not in the flow — flows have no cycles. A step reached twice (two
 * branches joining) is one flow step. Steps the start cannot reach are not in
 * the flow. Content written on a flow step (description, payload, state, …)
 * is kept by the step or connection it points at; only the topology is
 * rewritten.
 *
 * Returns null when the stored flow already is the derivation.
 */
/**
 * The flow steps of a walk from `entryId` through the steps `include` admits: a step at
 * each journey step and one on each connection travelled, retries left out, the content
 * already written on a previous flow's steps kept.
 */
function walkFlow(
  reading: ReturnType<typeof readGuided>,
  entryId: string | undefined,
  include: (componentId: string) => boolean,
  previous: Flow | undefined,
  ctx: KindContext,
): { steps: Record<string, FlowStep>; entryStepId?: string } {
  const previousByComponent = new Map<string, FlowStep>();
  const previousByConnection = new Map<string, FlowStep>();
  for (const step of Object.values(previous?.steps ?? {})) {
    if (step.componentId && !previousByComponent.has(step.componentId)) {
      previousByComponent.set(step.componentId, step);
    } else if (
      !step.componentId &&
      step.connectionId &&
      !previousByConnection.has(step.connectionId)
    ) {
      previousByConnection.set(step.connectionId, step);
    }
  }
  const idOf = (
    ids: Map<string, string>,
    previousBy: Map<string, FlowStep>,
  ): ((key: string) => string) => {
    return (key) => {
      let id = ids.get(key);
      if (!id) {
        id = previousBy.get(key)?.id ?? ctx.newId("step");
        ids.set(key, id);
      }
      return id;
    };
  };
  const stepId = idOf(new Map(), previousByComponent);
  const edgeStepId = idOf(new Map(), previousByConnection);

  const steps: Record<string, FlowStep> = {};
  /** The step on a travelled connection: it carries on to the step it reaches. */
  const travel = (exit: Connection): string => {
    const id = edgeStepId(exit.id);
    steps[id] = {
      ...content(previousByConnection.get(exit.id)),
      id,
      type: "action",
      connectionId: exit.id,
      next: stepId(exit.targetId),
    };
    return id;
  };
  const onPath = new Set<string>();
  const done = new Set<string>();
  const visit = (componentId: string): void => {
    if (done.has(componentId)) return;
    onPath.add(componentId);
    const component = reading.steps.get(componentId)!;
    const exits = (reading.outgoing.get(componentId) ?? []).filter(
      (connection) => !onPath.has(connection.targetId) && include(connection.targetId),
    );
    for (const exit of exits) visit(exit.targetId);
    const kept = content(previousByComponent.get(componentId));
    const branching = isGuidedDecision(component) || exits.length > 1;
    const step: FlowStep = {
      ...kept,
      id: stepId(componentId),
      type: branching ? "condition" : "action",
      componentId,
      ...(branching
        ? {
            branches: exits.map((exit) => ({
              label: exit.label ?? "",
              nextId: travel(exit),
            })),
            ...(kept.conditionLabel === undefined && { conditionLabel: component.name }),
          }
        : exits[0]
          ? { next: travel(exits[0]) }
          : {}),
    };
    if (branching && exits.length === 0) delete step.branches;
    steps[step.id] = step;
    onPath.delete(componentId);
    done.add(componentId);
  };
  if (entryId && include(entryId)) visit(entryId);
  return { steps, ...(entryId && include(entryId) ? { entryStepId: stepId(entryId) } : {}) };
}

/**
 * The sides each connection between steps takes (ADR-0013 amendment): an edge to a lane further
 * across leaves on the cross axis forward (down, LR), one to a lane before it on the cross axis
 * back (up), and both arrive on the main input. Every arrival on one side and every way out on
 * its own keeps an edge coming in from sharing a point with one going out — the back output sits
 * where the cross input is. An edge within a lane keeps the main axis, or the forward sides a
 * person gave it; only kind-set sides (a back output, a cross input across lanes) are taken off.
 * So "yes" drops into the next lane, "no" climbs or goes on, and a compensation climbs back
 * without crossing the path it undoes.
 */
export function guidedEdgeSides(
  diagram: DiagramModel,
  reading: GuidedReading,
): NonNullable<KindEdit["resides"]> {
  const cross = crossAxisSides(diagram.direction);
  const laneIndex = new Map(reading.lanes.map((lane, index) => [lane.id, index]));
  const changes: NonNullable<KindEdit["resides"]> = [];
  for (const list of reading.outgoing.values()) {
    for (const connection of list) {
      const from = laneIndex.get(reading.laneOf.get(connection.sourceId) ?? "") ?? 0;
      const to = laneIndex.get(reading.laneOf.get(connection.targetId) ?? "") ?? 0;
      let sourceSide: Connection["sourceSide"] | null;
      let targetSide: Connection["targetSide"] | null;
      if (to > from) {
        sourceSide = cross.sourceSide;
        targetSide = null;
      } else if (to < from) {
        sourceSide = cross.backSourceSide;
        targetSide = null;
      } else {
        sourceSide =
          connection.sourceSide === cross.backSourceSide ? null : (connection.sourceSide ?? null);
        targetSide =
          connection.targetSide === cross.backTargetSide ? null : (connection.targetSide ?? null);
      }
      if (
        (connection.sourceSide ?? null) !== sourceSide ||
        (connection.targetSide ?? null) !== targetSide
      ) {
        changes.push({ id: connection.id, sourceSide, targetSide });
      }
    }
  }
  return changes.sort((a, b) => a.id.localeCompare(b.id));
}

export function deriveGuidedFlow(diagram: DiagramModel, ctx: KindContext): KindEdit | null {
  const reading = readGuided(diagram);
  const start = reading.starts[0];
  const existingId = guidedFlowId(diagram);
  const previous = existingId ? diagram.snapshot.flows[existingId] : undefined;
  const flowId = previous?.id ?? existingId ?? ctx.newId("flow");
  const walked = walkFlow(reading, start?.id, () => true, previous, ctx);

  const flow: Flow = {
    ...(previous ?? {}),
    id: flowId,
    name: previous?.name ?? diagram.name,
    diagramId: diagram.id,
    steps: walked.steps,
    mermaid: "",
    ...(walked.entryStepId ? { entryStepId: walked.entryStepId } : {}),
  };
  if (!walked.entryStepId) delete flow.entryStepId;
  flow.mermaid = stepsToMermaid(flow, reading.components, reading.connections);

  // One flow per phase, entered at its start (spec guided-journey-sharing).
  const { phases, phaseOf } = guidedPhases(reading);
  const previousPhaseIds = guidedPhaseFlowIds(diagram);
  const phaseFlowIds: Record<string, string> = {};
  const phaseFlows: Flow[] = [];
  phases.forEach((phase, index) => {
    const id = previousPhaseIds[phase.startId] ?? ctx.newId("flow");
    phaseFlowIds[phase.startId] = id;
    const before = diagram.snapshot.flows[id];
    const steps = walkFlow(reading, phase.startId, (c) => phaseOf.get(c) === index, before, ctx);
    const phaseFlow: Flow = {
      ...(before ?? {}),
      id,
      name: `${diagram.name} — ${phase.name}`,
      diagramId: diagram.id,
      steps: steps.steps,
      mermaid: "",
      ...(steps.entryStepId ? { entryStepId: steps.entryStepId } : {}),
    };
    phaseFlow.mermaid = stepsToMermaid(phaseFlow, reading.components, reading.connections);
    if (!before || JSON.stringify(before) !== JSON.stringify(phaseFlow)) phaseFlows.push(phaseFlow);
  });
  const removedPhaseFlows = Object.entries(previousPhaseIds)
    .filter(([startId, id]) => phaseFlowIds[startId] !== id && diagram.snapshot.flows[id])
    .map(([, id]) => id);
  const samePhaseIds = JSON.stringify(previousPhaseIds) === JSON.stringify(phaseFlowIds);

  const sameFlow = previous !== undefined && JSON.stringify(previous) === JSON.stringify(flow);
  // The lane order names exactly the lanes there are: a new lane joins it where it was put, a
  // removed one leaves it.
  const laneOrder = reading.lanes.map((lane) => lane.id);
  const sameOrder = JSON.stringify(guidedLaneOrder(diagram)) === JSON.stringify(laneOrder);
  const sameData = existingId === flowId && sameOrder && samePhaseIds;
  // A lane renamed in the inspector: its header label follows the name.
  const renamedLanes = reading.lanes
    .filter((lane) => lane.swimlane && lane.swimlane.laneLabel !== lane.name)
    .map((lane) => ({ id: lane.id, name: lane.name }));
  // Lanes are bands across the reading axis: after a direction switch their headers turn too.
  const orientation = diagram.direction === "TB" ? "vertical" : "horizontal";
  const turnedLanes = reading.lanes
    .filter((lane) => (lane.swimlane?.orientation ?? "horizontal") !== orientation)
    .map((lane) => ({ id: lane.id, orientation }) as const);
  const resides = guidedEdgeSides(diagram, reading);
  if (
    resides.length === 0 &&
    sameFlow &&
    sameData &&
    renamedLanes.length === 0 &&
    turnedLanes.length === 0 &&
    phaseFlows.length === 0 &&
    removedPhaseFlows.length === 0
  )
    return null;
  const setFlows = [...(sameFlow ? [] : [flow]), ...phaseFlows];
  return {
    ...(resides.length > 0 && { resides }),
    ...(renamedLanes.length > 0 && { update: renamedLanes }),
    ...(turnedLanes.length > 0 && { laneOrientation: turnedLanes }),
    ...((setFlows.length > 0 || removedPhaseFlows.length > 0) && {
      flows: {
        ...(setFlows.length > 0 && { set: setFlows }),
        ...(removedPhaseFlows.length > 0 && { remove: removedPhaseFlows }),
      },
    }),
    ...(!sameData && {
      kindData: {
        ...(diagram.kindData ?? {}),
        [GUIDED_FLOW_ID_KEY]: flowId,
        [GUIDED_LANE_ORDER_KEY]: laneOrder,
        [GUIDED_PHASE_FLOWS_KEY]: phaseFlowIds,
      },
    }),
  };
}
