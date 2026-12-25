import type { Component } from "../model/component.types";
import type { Connection, ConnectionIntent } from "../model/connection.types";
import { semanticsToIntent } from "../model/connection-defaults";
import type { Flow, FlowStep } from "../model/flow.types";
import { conditionKindOf } from "./flow-condition-kind";
import { isTypedContainerType } from "@/features/elements/containment";

/** What a sequence participant is read from: any element, or a plugin snapshot rebuilt as one. */
export type MermaidParticipant = Pick<Component, "name" | "parentId"> & { type: string };
/** What a message is read from. */
export type MermaidMessage = Pick<
  Connection,
  "sourceId" | "targetId" | "label" | "interaction" | "kind" | "intent"
>;

/**
 * How a participant is named: a child of a typed container by its path,
 * "Pedidos › shard-2", so two shards called shard-1 in two stores stay two
 * participants; anything else by its name.
 */
export function participantName(
  componentId: string,
  components: Record<string, MermaidParticipant>,
): string | undefined {
  const component = components[componentId];
  if (!component) return undefined;
  const path = [component.name];
  let parentId = component.parentId;
  const seen = new Set<string>([componentId]);
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = components[parentId];
    if (!parent || !isTypedContainerType(parent.type)) break;
    path.unshift(parent.name);
    parentId = parent.parentId;
  }
  return path.join(" › ");
}

/** The alias comes from the element's own name, the last part of its path. */
function ownName(participant: string): string {
  const parts = participant.split(" › ");
  return parts[parts.length - 1];
}

const INTENT_ARROW: Record<ConnectionIntent, string> = {
  dependency: "-->",
  call: "->>",
  event: "-x",
  "data-flow": "=>>",
  "async-message": "-->>",
};

function getBranchSeparator(keyword: string): "else" | "and" | "option" | null {
  if (keyword === "alt") return "else";
  if (keyword === "par") return "and";
  if (keyword === "critical") return "option";
  return null;
}

function toAlias(name: string): string {
  return (
    name
      .replace(/[^a-zA-Z0-9\s]/g, "")
      .split(/\s+/)
      .map((word) => word[0]?.toUpperCase() ?? "")
      .join("")
      .slice(0, 6) || "P"
  );
}

function buildParticipantAliasMap(
  steps: FlowStep[],
  components: Record<string, MermaidParticipant>,
  connections: Record<string, MermaidMessage>,
): Map<string, string> {
  const namesOrdered: string[] = [];
  const seen = new Set<string>();

  const addName = (name: string) => {
    if (!seen.has(name)) {
      seen.add(name);
      namesOrdered.push(name);
    }
  };

  for (const step of steps) {
    if (step.componentId) {
      const name = participantName(step.componentId, components);
      if (name) addName(name);
    }
    if (step.connectionId) {
      const conn = connections[step.connectionId];
      if (conn) {
        const srcName = participantName(conn.sourceId, components);
        const tgtName = participantName(conn.targetId, components);
        if (srcName) addName(srcName);
        if (tgtName) addName(tgtName);
      }
    }
  }

  const aliasMap = new Map<string, string>();
  const usedAliases = new Set<string>();

  for (const name of namesOrdered) {
    let alias = toAlias(ownName(name));
    let counter = 2;
    while (usedAliases.has(alias)) {
      alias = `${toAlias(ownName(name))}${counter}`;
      counter += 1;
    }
    usedAliases.add(alias);
    aliasMap.set(name, alias);
  }

  return aliasMap;
}

export function stepsToMermaid(
  flow: Flow,
  components: Record<string, MermaidParticipant>,
  connections: Record<string, MermaidMessage>,
): string {
  const lines = ["sequenceDiagram"];
  const visited = new Set<string>();

  const orderedSteps: FlowStep[] = [];
  const collectVisited = new Set<string>();

  function collectSteps(stepId: string) {
    if (!stepId || collectVisited.has(stepId)) return;
    collectVisited.add(stepId);
    const step = flow.steps[stepId];
    if (!step) return;
    orderedSteps.push(step);
    if (step.branches) {
      step.branches.forEach((branch) => collectSteps(branch.nextId));
    }
    if (step.next) collectSteps(step.next);
  }

  if (flow.entryStepId) collectSteps(flow.entryStepId);

  const aliasMap = buildParticipantAliasMap(orderedSteps, components, connections);

  aliasMap.forEach((participantAlias, name) => {
    lines.push(`  participant ${participantAlias} as ${name}`);
  });

  const alias = (name: string) => aliasMap.get(name) ?? name;

  function emitStep(step: FlowStep, indent = "  ") {
    if (step.connectionId) {
      const connection = connections[step.connectionId];
      if (connection) {
        const isResponse = step.payloadDirection === "response";
        const sourceId = isResponse ? connection.targetId : connection.sourceId;
        const targetId = isResponse ? connection.sourceId : connection.targetId;
        const sourceName = participantName(sourceId, components) ?? "?";
        const targetName = participantName(targetId, components) ?? "?";
        const intent = step.connectionIntent ?? semanticsToIntent(connection);
        /**
         * The glyph carries two facts, and both have to survive the trip: a
         * dashed stem means the message is travelling back, and a `)` head
         * means nobody waits for it. Choosing on `isAsync` alone rewrote every
         * reply as a fire-and-forget, and the arrow degraded a step further on
         * each round trip — `-->>` to `-)` to `-x`.
         */
        const arrow = isResponse
          ? step.isAsync
            ? "--)"
            : "-->>"
          : step.isAsync
            ? "-)"
            : INTENT_ARROW[intent];
        const messageLabel = step.note?.trim() || connection.label;
        lines.push(`${indent}${alias(sourceName)}${arrow}${alias(targetName)}: ${messageLabel}`);
        if (step.description) {
          lines.push(`${indent}Note over ${alias(sourceName)}: ${step.description}`);
        }
        if (step.payload) {
          const payloadNote =
            step.payloadDirection === "response"
              ? `${indent}Note over ${alias(targetName)},${alias(sourceName)}: ← ${step.payload}`
              : `${indent}Note over ${alias(sourceName)},${alias(targetName)}: → ${step.payload}`;
          lines.push(payloadNote);
        }
        if (step.duration) {
          lines.push(`${indent}Note right of ${alias(targetName)}: ${step.duration}`);
        }
      }
    } else if (step.componentId) {
      const componentName = participantName(step.componentId, components) ?? "?";
      const content = step.note ?? step.description;
      if (content) {
        lines.push(`${indent}Note over ${alias(componentName)}: ${content}`);
      }
      if (step.payload) {
        const payloadNote =
          step.payloadDirection === "response"
            ? `${indent}Note over ${alias(componentName)}: ← ${step.payload}`
            : `${indent}Note over ${alias(componentName)}: → ${step.payload}`;
        lines.push(payloadNote);
      }
      if (step.duration) {
        lines.push(`${indent}Note right of ${alias(componentName)}: ${step.duration}`);
      }
    }
  }

  function walk(stepId: string, indent = "  ") {
    if (visited.has(stepId)) return;
    visited.add(stepId);

    const step = flow.steps[stepId];
    if (!step) return;

    if (step.type === "condition" && step.branches && step.branches.length > 0) {
      const keyword = conditionKindOf(step);
      const firstLabel = step.branches[0]?.label?.trim();
      lines.push(`${indent}${keyword}${firstLabel ? ` ${firstLabel}` : ""}`);
      const separator = getBranchSeparator(keyword);
      step.branches.forEach((branch, branchIndex) => {
        if (branchIndex > 0 && separator) {
          lines.push(`${indent}${separator} ${branch.label}`);
        }
        walk(branch.nextId, `${indent}  `);
      });
      lines.push(`${indent}end`);
    } else {
      emitStep(step, indent);
      if (step.next) walk(step.next, indent);
    }
  }

  if (flow.entryStepId) walk(flow.entryStepId);

  return lines.join("\n");
}

export function parseMermaidToSteps(
  mermaid: string,
  components: Record<string, Component>,
  connections: Record<string, Connection>,
): Record<string, FlowStep> {
  const steps: Record<string, FlowStep> = {};
  const compByName = new Map<string, string>();
  for (const c of Object.values(components)) {
    compByName.set(c.name.toLowerCase(), c.id);
  }

  const mermaidLines = mermaid
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  // `participant API as API Gateway`: the text after `as` is the component, the short name is what
  // the arrows and notes use (stepsToMermaid writes both).
  const aliasToName = new Map<string, string>();
  for (const line of mermaidLines) {
    const declared = line.match(/^(?:participant|actor)\s+(\S+)\s+as\s+(.+)$/i);
    if (declared) aliasToName.set(declared[1].toLowerCase(), declared[2].trim().toLowerCase());
  }
  const componentIdOf = (name: string): string | undefined =>
    compByName.get(aliasToName.get(name) ?? name);

  let order = 0;
  const stepIds: string[] = [];

  for (const line of mermaidLines) {
    const noteMatch = line.match(/^Note\s+over\s+([^:]+):\s*(.+)$/i);
    if (noteMatch) {
      const name = noteMatch[1].trim().toLowerCase();
      const note = noteMatch[2].trim();
      const compId = componentIdOf(name);
      const id = `parsed-${order}`;
      stepIds.push(id);
      steps[id] = { id, type: "action", componentId: compId, note };
      order++;
      continue;
    }

    // Every sequence arrow, dashed or not: `->>` `-->>` `->` `-->`, then `-x` `--x` `-)` `--)`.
    // The `>` forms go first so a name such as `my-x-service` is not cut at `-x`. A `+` or `-`
    // before the target is an activation marker, not part of its name.
    const arrowMatch =
      line.match(/^(.+?)\s*-{1,2}>>?\s*[+-]?\s*(.+?):\s*(.+)$/) ??
      line.match(/^(.+?)\s*-{1,2}[x)]\s*[+-]?\s*(.+?):\s*(.+)$/);
    if (arrowMatch) {
      const srcName = arrowMatch[1].trim().toLowerCase();
      const tgtName = arrowMatch[2].trim().toLowerCase();
      const label = arrowMatch[3].trim();
      const srcId = componentIdOf(srcName);
      const tgtId = componentIdOf(tgtName);

      let connId: string | undefined;
      if (srcId && tgtId) {
        const conn = Object.values(connections).find(
          (c) => c.sourceId === srcId && c.targetId === tgtId,
        );
        connId = conn?.id;
      }

      const id = `parsed-${order}`;
      stepIds.push(id);
      steps[id] = {
        id,
        type: "action",
        componentId: srcId,
        connectionId: connId,
        note: label,
      };
      order++;
      continue;
    }
  }

  for (let i = 0; i < stepIds.length - 1; i++) {
    steps[stepIds[i]].next = stepIds[i + 1];
  }

  return steps;
}
