import i18n from "@/infrastructure/i18n";
import {
  isPanelComponent,
  isProcessNodeComponent,
} from "@/features/diagram/model/component.guards";
import { parseMermaidFlowchart } from "@/features/diagram/utils/import-mermaid-flowchart";
import { parseMermaidSequence } from "@/features/diagram/utils/import-mermaid-sequence";
import { resolveConnectionSemantics } from "@/features/diagram/model/connection-defaults";
import type { Component } from "@/features/diagram/model/component.types";
import type { NodeLayout } from "@/features/diagram/model/layout.types";
import type { FlowStep } from "@/features/diagram/model/flow.types";
import type {
  ImportContext,
  ImportResult,
  PluginComponentInput,
  PluginFlowStepInput,
} from "@/features/plugins/plugin.types";
import { isBlockHeader, isC4Header, isStateHeader, readMermaidHeader } from "./header";
import { readArchitecture } from "./architecture";
import { readC4 } from "./c4";
import { readEr } from "./er";
import { readState } from "./state";
import { readClass } from "./class";
import { readBlock } from "./block";

/** A parsed element as the importer vocabulary: process nodes keep their shape, panels and C4 types their type. */
function toInput(component: Component, layout: NodeLayout | undefined): PluginComponentInput[] {
  if (!layout) return [];
  const base = {
    key: component.id,
    name: component.name,
    ...(component.parentId ? { parentKey: component.parentId } : {}),
    x: layout.x,
    y: layout.y,
    ...(layout.width !== undefined ? { width: layout.width } : {}),
    ...(layout.height !== undefined ? { height: layout.height } : {}),
  };
  if (isProcessNodeComponent(component)) {
    return [{ ...base, type: "process-node", flowShape: component.flowShape }];
  }
  if (isPanelComponent(component)) return [{ ...base, type: "panel" }];
  return [{ ...base, type: component.type }];
}

function toStepInput(step: FlowStep): PluginFlowStepInput {
  return {
    key: step.id,
    kind: step.type,
    ...(step.title !== undefined ? { title: step.title } : {}),
    ...(step.componentId ? { componentKey: step.componentId } : {}),
    ...(step.connectionId ? { connectionKey: step.connectionId } : {}),
    ...(step.note !== undefined ? { note: step.note } : {}),
    ...(step.description !== undefined ? { description: step.description } : {}),
    ...(step.payload !== undefined ? { payload: step.payload } : {}),
    ...(step.payloadDirection ? { payloadDirection: step.payloadDirection } : {}),
    ...(step.duration !== undefined ? { duration: step.duration } : {}),
    ...(step.isAsync ? { isAsync: true } : {}),
    ...(step.next ? { next: step.next } : {}),
    ...(step.branches?.length
      ? { branches: step.branches.map((b) => ({ label: b.label, next: b.nextId })) }
      : {}),
    ...(step.conditionKind ? { conditionKind: step.conditionKind } : {}),
    ...(step.conditionLabel !== undefined ? { conditionLabel: step.conditionLabel } : {}),
  };
}

/** The `title` line of a sequence diagram, or a neutral name. */
function sequenceTitle(text: string): string {
  const title = /^\s*title\s*:?\s*(.+)$/m.exec(text)?.[1]?.trim();
  return title || i18n.t("languages.mermaid.sequenceFlowName");
}

/**
 * Mermaid's `parse` (ADR-0015): a `flowchart` as process nodes with their shapes, subgraph panels
 * and labelled connections (plugin API 1.24); a `sequenceDiagram` as its participants, the
 * connections with their interaction, and one flow over them (plugin API 1.25);
 * `architecture-beta`, C4 and `erDiagram` through their readers (plugin API 1.26); `stateDiagram`,
 * `classDiagram` and `block-beta` through theirs. It runs the
 * parsers the Flows panel runs, against an empty diagram, and maps their plans; layouts are
 * already relative to their panel, which is what `parentKey` expects.
 *
 * A journey or a swimlane is guided-kind content and returns nothing but a warning.
 */
export function parseMermaid(text: string, ctx: ImportContext): ImportResult {
  const header = readMermaidHeader(text);
  if (header === "architecture-beta") return readArchitecture(text, ctx).result;
  if (header === "erDiagram") return readEr(text, ctx).result;
  if (isStateHeader(header)) return readState(text, ctx).result;
  if (header === "classDiagram") return readClass(text, ctx).result;
  if (isBlockHeader(header)) return readBlock(text, ctx).result;
  if (isC4Header(header)) return readC4(text, ctx).result;
  if (header === "sequenceDiagram") {
    const plan = parseMermaidSequence(text, {}, {}, ctx.anchor);
    const layoutOf = new Map(plan.layouts.map((layout) => [layout.elementId, layout]));
    return {
      components: plan.newComponents.flatMap((c) => toInput(c, layoutOf.get(c.id))),
      connections: plan.newConnections.map((connection) => {
        const { interaction, kind } = resolveConnectionSemantics(connection);
        return {
          key: connection.id,
          source: connection.sourceId,
          target: connection.targetId,
          ...(connection.label ? { label: connection.label } : {}),
          interaction,
          ...(kind ? { kind } : {}),
        };
      }),
      flows: plan.entryStepId
        ? [
            {
              name: sequenceTitle(text),
              entryKey: plan.entryStepId,
              steps: Object.values(plan.steps).map(toStepInput),
            },
          ]
        : [],
      warnings: [],
    };
  }
  if (header !== "flowchart") {
    return {
      components: [],
      connections: [],
      warnings: [i18n.t("languages.mermaid.parseOnlyFlowchart")],
    };
  }
  const plan = parseMermaidFlowchart(text, {}, {}, ctx.anchor);
  const layoutOf = new Map(plan.layouts.map((layout) => [layout.elementId, layout]));
  return {
    components: plan.newComponents.flatMap((c) => toInput(c, layoutOf.get(c.id))),
    connections: plan.newConnections.map((connection) => ({
      source: connection.sourceId,
      target: connection.targetId,
      ...(connection.label ? { label: connection.label } : {}),
    })),
    warnings: plan.warnings.map((warning) =>
      i18n.t(`flows.importDialog.warnings.${warning.key}`, warning.params),
    ),
  };
}
