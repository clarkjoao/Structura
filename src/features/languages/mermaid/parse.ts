import i18n from "@/infrastructure/i18n";
import {
  isPanelComponent,
  isProcessNodeComponent,
} from "@/features/diagram/model/component.guards";
import { parseMermaidFlowchart } from "@/features/diagram/utils/import-mermaid-flowchart";
import type {
  ImportContext,
  ImportResult,
  PluginComponentInput,
} from "@/features/plugins/plugin.types";
import { readMermaidHeader } from "./header";

/**
 * Mermaid's `parse` (ADR-0015, plugin API 1.24): a `flowchart` as the importer vocabulary —
 * process nodes with their shapes, subgraph panels holding their members, labelled connections.
 * It runs the same parser as the Flows panel's import, against an empty diagram, and maps the
 * plan; layouts are already relative to their panel, which is what `parentKey` expects.
 *
 * Other headers are not graphs the vocabulary can hold (a sequence is a flow, a journey or a
 * swimlane is guided-kind content) and return nothing but a warning.
 */
export function parseMermaid(text: string, ctx: ImportContext): ImportResult {
  if (readMermaidHeader(text) !== "flowchart") {
    return {
      components: [],
      connections: [],
      warnings: [i18n.t("languages.mermaid.parseOnlyFlowchart")],
    };
  }
  const plan = parseMermaidFlowchart(text, {}, {}, ctx.anchor);
  const layoutOf = new Map(plan.layouts.map((layout) => [layout.elementId, layout]));

  const components = plan.newComponents.flatMap((component): PluginComponentInput[] => {
    const layout = layoutOf.get(component.id);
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
    return [];
  });

  return {
    components,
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
