import type { DiagramSnapshot, PluginComponentSnapshot } from "../types/plugin.types";
import { escapeXml } from "../xml";
import { elementOfComponent, relationshipByWord, type ElementType } from "./elements";
import { ARCHIMATE_NAMESPACE } from "./read";

/**
 * A diagram → an ArchiMate Model Exchange File (the Open Group's XML): the elements, the
 * relationships and one view with where everything sits.
 *
 * - A component of this plugin's pack is its element type. Other components are the nearest
 *   ArchiMate element: a person a Business actor, a system, container or anything else an
 *   Application component, a table a Data object, a panel a Grouping.
 * - A connection is a relationship of the type its technology names (Serving, Flow, …), else an
 *   Association; its label is the relationship's name.
 * - Text elements are not exported. Identifiers are `id-<n>`.
 */

const FALLBACK: Record<string, string> = {
  person: "BusinessActor",
  system: "ApplicationComponent",
  "external-element": "ApplicationComponent",
  "db-table": "DataObject",
  panel: "Grouping",
};

function typeOfComponent(component: PluginComponentSnapshot): string {
  const own: ElementType | undefined = elementOfComponent(component.type, component.cloudServiceId);
  if (own) return own.xsi;
  if (/database|datastore|db\b/i.test(component.type)) return "DataObject";
  return FALLBACK[component.type] ?? "ApplicationComponent";
}

const DEFAULT_SIZE = { width: 120, height: 55 };

export function toExchange(diagram: DiagramSnapshot): string {
  const components = diagram.components.filter((c) => c.type !== "text");
  const ids = new Map<string, string>();
  components.forEach((component, index) => ids.set(component.id, `id-${index + 1}`));
  const connections = diagram.connections.filter((c) => ids.has(c.sourceId) && ids.has(c.targetId));
  const relationshipId = (index: number) => `id-r${index + 1}`;
  const name = (value: string, indent: string) =>
    value ? `\n${indent}<name xml:lang="en">${escapeXml(value)}</name>` : "";

  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(
    `<model xmlns="${ARCHIMATE_NAMESPACE}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="${ARCHIMATE_NAMESPACE} http://www.opengroup.org/xsd/archimate/3.1/archimate3_Diagram.xsd" identifier="id-model">`,
  );
  lines.push(`  <name xml:lang="en">${escapeXml(diagram.name || "Structura")}</name>`);

  lines.push("  <elements>");
  for (const component of components) {
    const documentation = component.description
      ? `\n      <documentation xml:lang="en">${escapeXml(component.description)}</documentation>`
      : "";
    lines.push(
      `    <element identifier="${ids.get(component.id)}" xsi:type="${typeOfComponent(component)}">` +
        `${name(component.label, "      ")}${documentation}\n    </element>`,
    );
  }
  lines.push("  </elements>");

  lines.push("  <relationships>");
  connections.forEach((connection, index) => {
    const type = relationshipByWord(connection.technology) ?? "Association";
    lines.push(
      `    <relationship identifier="${relationshipId(index)}" source="${ids.get(connection.sourceId)}" target="${ids.get(connection.targetId)}" xsi:type="${type}">` +
        `${name(connection.label, "      ")}\n    </relationship>`,
    );
  });
  lines.push("  </relationships>");

  lines.push("  <views>", "    <diagrams>");
  lines.push(`      <view identifier="id-view" xsi:type="Diagram">`);
  lines.push(`        <name xml:lang="en">${escapeXml(diagram.name || "Structura")}</name>`);
  const nodeId = (id: string) => `id-n${ids.get(id)!.slice(3)}`;
  for (const component of components) {
    const x = Math.round(component.position?.x ?? 0);
    const y = Math.round(component.position?.y ?? 0);
    const width = Math.round(component.size?.width ?? DEFAULT_SIZE.width);
    const height = Math.round(component.size?.height ?? DEFAULT_SIZE.height);
    lines.push(
      `        <node identifier="${nodeId(component.id)}" elementRef="${ids.get(component.id)}" xsi:type="Element" x="${x}" y="${y}" w="${width}" h="${height}"/>`,
    );
  }
  connections.forEach((connection, index) => {
    lines.push(
      `        <connection identifier="id-c${index + 1}" relationshipRef="${relationshipId(index)}" xsi:type="Relationship" source="${nodeId(connection.sourceId)}" target="${nodeId(connection.targetId)}"/>`,
    );
  });
  lines.push("      </view>", "    </diagrams>", "  </views>", "</model>");
  return lines.join("\n") + "\n";
}
