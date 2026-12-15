import {
  stepsToMermaid,
  type MermaidMessage,
  type MermaidParticipant,
} from "@/features/diagram/utils/flow-mermaid";
import type { Flow, FlowStep } from "@/features/diagram/model/flow.types";
import type {
  DiagramSnapshot,
  PluginFlowSnapshot,
  PluginFlowStepSnapshot,
} from "@/features/plugins/plugin.types";

/**
 * Mermaid's `serialize` (ADR-0015, plugin API 1.25): the diagram's flows as Markdown, one
 * `sequenceDiagram` block per flow — the same text the "mermaid" export format writes, read from
 * the plugin snapshot instead of the model, so any surface holding a snapshot can write it.
 */

function toStep(step: PluginFlowStepSnapshot): FlowStep {
  return {
    id: step.id,
    type: step.kind,
    ...(step.title !== null ? { title: step.title } : {}),
    ...(step.componentId !== null ? { componentId: step.componentId } : {}),
    ...(step.connectionId !== null ? { connectionId: step.connectionId } : {}),
    ...(step.note !== null ? { note: step.note } : {}),
    ...(step.description !== null ? { description: step.description } : {}),
    ...(step.payload !== null ? { payload: step.payload } : {}),
    ...(step.payloadDirection !== null ? { payloadDirection: step.payloadDirection } : {}),
    ...(step.duration !== null ? { duration: step.duration } : {}),
    ...(step.isAsync ? { isAsync: true } : {}),
    ...(step.next !== null ? { next: step.next } : {}),
    ...(step.branches.length > 0
      ? { branches: step.branches.map((b) => ({ label: b.label, nextId: b.next })) }
      : {}),
    ...(step.conditionKind !== null ? { conditionKind: step.conditionKind } : {}),
    ...(step.conditionLabel !== null ? { conditionLabel: step.conditionLabel } : {}),
  };
}

function toFlow(flow: PluginFlowSnapshot, diagramId: string): Flow {
  return {
    id: flow.id,
    name: flow.name,
    mermaid: "",
    diagramId,
    ...(flow.entryStepId !== null ? { entryStepId: flow.entryStepId } : {}),
    steps: Object.fromEntries(flow.steps.map((step) => [step.id, toStep(step)])),
  };
}

export function serializeMermaid(diagram: DiagramSnapshot): string {
  const participants: Record<string, MermaidParticipant> = Object.fromEntries(
    diagram.components.map((c) => [c.id, { name: c.label, parentId: c.parentId, type: c.type }]),
  );
  const messages: Record<string, MermaidMessage> = Object.fromEntries(
    diagram.connections.map((c) => [
      c.id,
      {
        sourceId: c.sourceId,
        targetId: c.targetId,
        label: c.label,
        ...(c.interaction ? { interaction: c.interaction } : {}),
        ...(c.kind ? { kind: c.kind } : {}),
      },
    ]),
  );
  return (diagram.flows ?? [])
    .map((flow) => {
      const text = stepsToMermaid(toFlow(flow, diagram.id), participants, messages);
      return `## ${flow.name}\n\n\`\`\`mermaid\n${text}\n\`\`\``;
    })
    .join("\n\n");
}
