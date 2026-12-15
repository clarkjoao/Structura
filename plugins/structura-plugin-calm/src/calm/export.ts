import type {
  DiagramSnapshot,
  PluginComponentSnapshot,
  PluginConnectionSnapshot,
} from "../types/plugin.types";
import { PROTOCOLS } from "./model";

/**
 * A diagram → CALM JSON (release 1.x): the way back.
 *
 * - Elements: a person is an `actor`, a system a `system`, a database or table a `database`, a
 *   container technologied "Web client", "LDAP" or "Network" a `webclient`, `ldap` or `network`, a
 *   panel a `system` when drawn as a system boundary, a `network` when drawn as a network boundary, a `service` inside another panel and an `ecosystem` at the top, anything else a
 *   `service`. `unique-id` is the name as a slug, made unique. The technology goes in `metadata`.
 * - A panel's children are a `composed-of` relationship (`deployed-in` for a network panel).
 * - A connection is `connects`, or `interacts` when it leaves an actor. Its technology is the
 *   `protocol` when CALM defines it, else it stays in `metadata`.
 * - A recorded flow is a flow whose transitions are its steps over connections.
 *
 * What CALM has and Structura does not (controls, interfaces, ADRs) is not written.
 */

export const CALM_SCHEMA = "https://calm.finos.org/release/1.3/meta/calm.json";

const slug = (name: string): string =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";

const TECHNOLOGY_TYPES: Record<string, string> = {
  "web client": "webclient",
  webclient: "webclient",
  ldap: "ldap",
  network: "network",
};

function nodeTypeOf(component: PluginComponentSnapshot): string {
  switch (component.type) {
    case "person":
      return "actor";
    case "system":
    case "external-element":
      return "system";
    case "panel":
      // A system panel is a `system` (C4 reads it as one); a network panel a `network`. Any other
      // panel inside another is a `service` that holds parts, and one at the top an `ecosystem`.
      if (component.boundaryType === "network") return "network";
      if (component.boundaryType === "system") return "system";
      return component.parentId ? "service" : "ecosystem";
    case "db-table":
      return "database";
    default:
      if (/database|datastore|db\b/i.test(component.type)) return "database";
      // The technology an import gave them: the way back restores the node type.
      return TECHNOLOGY_TYPES[(component.technology ?? "").trim().toLowerCase()] ?? "service";
  }
}

const protocolOf = (technology: string | null): string | undefined =>
  PROTOCOLS.find((p) => p.toLowerCase() === (technology ?? "").trim().toLowerCase());

export function toCalm(diagram: DiagramSnapshot): string {
  const used = new Set<string>();
  const unique = (base: string): string => {
    let id = base;
    for (let n = 2; used.has(id); n += 1) id = `${base}-${n}`;
    used.add(id);
    return id;
  };

  const idOf = new Map<string, string>();
  for (const component of diagram.components) idOf.set(component.id, unique(slug(component.label)));
  const typeOf = new Map(diagram.components.map((c) => [c.id, nodeTypeOf(c)]));

  const nodes = diagram.components.map((component) => ({
    "unique-id": idOf.get(component.id)!,
    "node-type": typeOf.get(component.id)!,
    name: component.label,
    description: component.description?.trim() || component.label,
    // A technology that only names the node type is the type; anything else is kept.
    ...(component.technology && !TECHNOLOGY_TYPES[component.technology.trim().toLowerCase()]
      ? { metadata: { technology: component.technology } }
      : {}),
  }));

  const relationships: Array<Record<string, unknown>> = [];

  // Containment: one relationship per panel, over its direct children.
  for (const panel of diagram.components) {
    const children = diagram.components.filter((c) => c.parentId === panel.id);
    if (children.length === 0) continue;
    const kind = typeOf.get(panel.id) === "network" ? "deployed-in" : "composed-of";
    relationships.push({
      "unique-id": unique(`${idOf.get(panel.id)}-${kind}`),
      description: `${panel.label} ${kind === "deployed-in" ? "hosts" : "is composed of"} ${children.length} node${children.length === 1 ? "" : "s"}`,
      "relationship-type": {
        [kind]: { container: idOf.get(panel.id), nodes: children.map((c) => idOf.get(c.id)) },
      },
    });
  }

  const relationshipOf = new Map<string, string>();
  for (const connection of diagram.connections as readonly PluginConnectionSnapshot[]) {
    const source = idOf.get(connection.sourceId);
    const target = idOf.get(connection.targetId);
    if (!source || !target) continue;
    const id = unique(`${source}-${target}`);
    relationshipOf.set(connection.id, id);
    const protocol = protocolOf(connection.technology);
    const description = connection.label?.trim() || connection.description?.trim();
    const interacts = typeOf.get(connection.sourceId) === "actor";
    relationships.push({
      "unique-id": id,
      ...(description ? { description } : {}),
      ...(protocol ? { protocol } : {}),
      "relationship-type": interacts
        ? { interacts: { actor: source, nodes: [target] } }
        : { connects: { source: { node: source }, destination: { node: target } } },
      ...(!protocol && connection.technology
        ? { metadata: { technology: connection.technology } }
        : {}),
    });
  }

  const flows = (diagram.flows ?? []).flatMap((flow) => {
    const transitions = flow.steps.flatMap((step, index) => {
      const relationship = step.connectionId ? relationshipOf.get(step.connectionId) : undefined;
      if (!relationship) return [];
      return [
        {
          "relationship-unique-id": relationship,
          "sequence-number": index + 1,
          description: step.title?.trim() || step.description?.trim() || flow.name,
          ...(step.payloadDirection === "response" ? { direction: "destination-to-source" } : {}),
        },
      ];
    });
    if (transitions.length === 0) return [];
    return [
      {
        "unique-id": unique(slug(flow.name)),
        name: flow.name,
        description: flow.description?.trim() || flow.name,
        transitions,
      },
    ];
  });

  return `${JSON.stringify(
    { $schema: CALM_SCHEMA, nodes, relationships, ...(flows.length > 0 ? { flows } : {}) },
    null,
    2,
  )}\n`;
}
