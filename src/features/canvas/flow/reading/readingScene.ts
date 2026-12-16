import { conditionKindOf, isConditionStep, resolveStepEndpoint } from "@/features/diagram/utils";
import type { Component, Connection, FlowConditionKind, FlowStep } from "@/features/diagram";
import { componentSwatchColor, componentTechnology } from "../../nodes/componentColor";
import { formatTargetPath, visibleTargetIn } from "../visibleTarget";

/** The element a step happens at, said the way the reading rail says it. */
export interface StepTarget {
  name: string;
  /** The element's technology, when it carries one. */
  detail?: string;
  /** Palette color of the element's category, for the swatch. */
  color: string;
}

/** Already-translated fallbacks, so the heading stays free of React and i18next. */
export interface StepHeadingLabels {
  componentRemoved: string;
  connectionRemoved: string;
  /** The step names a route that is no longer on the diagram. */
  endpointRemoved: string;
  connection: string;
  untitled: string;
  /** What each kind of branch point is called, for one that carries no question. */
  conditionKinds: Record<FlowConditionKind, string>;
}

/**
 * Where the step lands.
 *
 * A step on a connection happens at the end the payload arrives on — the target
 * for a request, the source for the response coming back — which is what makes
 * "no Antifraude" and then "no Gateway" read as one round trip rather than as
 * the same edge said twice. A step on a node alone happens *at* that node.
 *
 * The connection is asked first even when the step also names a component,
 * because a step that names a connection is a call and the call decides where
 * it lands. Many steps carry both: the Mermaid importer writes the message's
 * *sender* into `componentId`, so consulting that first said a call to the
 * antifraud service happened at the payments service that made it.
 */
export function describeStepTarget(
  step: FlowStep | null | undefined,
  components: Record<string, Component>,
  connections: Record<string, Connection>,
  compactIds: ReadonlySet<string> = NO_COMPACT,
): StepTarget | null {
  if (!step) return null;

  if (step.connectionId) {
    const connection = connections[step.connectionId];
    if (connection) {
      const landsOn =
        step.payloadDirection === "response" ? connection.sourceId : connection.targetId;
      const component = components[landsOn];
      if (component) return toTarget(component, components, compactIds);
    }
  }

  if (step.componentId) {
    const component = components[step.componentId];
    return component ? toTarget(component, components, compactIds) : null;
  }

  return null;
}

const NO_COMPACT: ReadonlySet<string> = new Set();

/**
 * An element's name as the reading says it: a child hidden inside a compact
 * container is named by its path — `Pedidos › shard-2` — since the canvas
 * shows only the container. The container is not expanded for it.
 */
function readingName(
  component: Component,
  components: Record<string, Component>,
  compactIds: ReadonlySet<string>,
): string {
  if (compactIds.size === 0) return component.name;
  const target = visibleTargetIn(components, compactIds, component.id);
  return target?.hidden ? formatTargetPath(target.path) : component.name;
}

function toTarget(
  component: Component,
  components: Record<string, Component>,
  compactIds: ReadonlySet<string>,
): StepTarget {
  return {
    name: readingName(component, components, compactIds),
    detail: componentTechnology(component),
    color: componentSwatchColor(component),
  };
}

/**
 * The one line that names a step in the spine.
 *
 * The author's own heading wins: it is the only thing on the step written for
 * a reader rather than derived from what the step points at. Everything below
 * it is a fallback, in the order a reader would recognise the step by.
 *
 * A named route comes next, above the node and the edge: a reader stopped on a
 * call wants to know *what was called*, and the node is the weaker answer to
 * that — in a recorded script it is the sender — while an edge label names a
 * channel rather than an operation. Nothing existing changes, since a step
 * names a route only once someone points it at one.
 */
export function describeStepHeading(
  step: FlowStep,
  components: Record<string, Component>,
  connections: Record<string, Connection>,
  labels: StepHeadingLabels,
  compactIds: ReadonlySet<string> = NO_COMPACT,
): string {
  if (step.title?.trim()) return step.title.trim();

  // A condition is its question. It sits on a node like any other step, but
  // the node is only where the question is asked — the scene says that on its
  // own line, and a spine row reading "Antifraude" would hide the fork.
  if (isConditionStep(step) && step.conditionLabel?.trim()) return step.conditionLabel.trim();

  const endpoint = resolveStepEndpoint(step, components);
  if (endpoint.kind === "present") return endpoint.label;
  // Said rather than fallen back from: an author who pointed a step at a route
  // and later deleted it would otherwise see the heading quietly revert and
  // believe the link was still there.
  if (endpoint.kind === "gone") return labels.endpointRemoved;

  if (step.componentId) {
    const component = components[step.componentId];
    return component ? readingName(component, components, compactIds) : labels.componentRemoved;
  }

  if (step.connectionId) {
    const connection = connections[step.connectionId];
    if (!connection) return labels.connectionRemoved;
    return connection.label?.trim() || labels.connection;
  }

  if (step.conditionLabel?.trim()) return step.conditionLabel.trim();
  if (step.note?.trim()) return step.note.trim();

  // A branch point nobody wrote a question for is still not untitled: what it
  // *is* — a choice, a loop, threads running alongside — is the one thing about
  // it that is always known. Imported blocks arrive exactly this way.
  if (isConditionStep(step)) return labels.conditionKinds[conditionKindOf(step)];

  return labels.untitled;
}
