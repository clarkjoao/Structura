import type {
  PluginComponentInput,
  PluginConnectionInput,
  PluginFlowInput,
  PluginFlowStepInput,
} from "../types/plugin.types";
import { asArray, asString, endsOf, isRecord, type CalmNode } from "./model";
import type { CalmRead } from "./read";

/**
 * CALM → the importer vocabulary (no positions: the host places the graph).
 *
 * Nodes by `node-type`: `actor` a person, `system` and `ecosystem` a system, `service` and
 * `webclient` and `ldap` a container (the last two named in its technology), `database` a cylinder
 * step, `data-asset` a document step, `network` a container tagged network; any other type a
 * container naming it. A node that holds others through `deployed-in` / `composed-of` is a panel
 * (a network panel for `network`, a system panel for `system` / `ecosystem`), and those nodes sit
 * inside it. `connects` is a connection (the protocol its technology, the description its
 * label), `interacts` a connection from the actor to each node. Controls, interfaces, metadata,
 * ADR links and `options` are not drawn.
 */

interface Element {
  type: string;
  technology?: string;
  flowShape?: PluginComponentInput["flowShape"];
}

function leafFor(nodeType: string): Element {
  switch (nodeType) {
    case "actor":
      return { type: "person" };
    case "system":
    case "ecosystem":
      return { type: "system" };
    case "database":
      return { type: "process-node", flowShape: "cylinder" };
    case "data-asset":
      return { type: "process-node", flowShape: "document" };
    case "webclient":
      return { type: "container", technology: "Web client" };
    case "ldap":
      return { type: "container", technology: "LDAP" };
    case "network":
      return { type: "container", technology: "Network" };
    case "service":
      return { type: "container" };
    default:
      return { type: "container", technology: nodeType };
  }
}

const boundaryFor = (nodeType: string): string | undefined =>
  nodeType === "network"
    ? "network"
    : nodeType === "system" || nodeType === "ecosystem"
      ? "system"
      : undefined;

/** The description a node gets: its own, and the architecture it details when it names one. */
function describe(node: CalmNode): string | undefined {
  const detailed = asString(node.details?.["detailed-architecture"]);
  return (
    [asString(node.description), detailed ? `Detailed architecture: ${detailed}` : undefined]
      .filter(Boolean)
      .join("\n") || undefined
  );
}

export interface CalmGraph {
  components: PluginComponentInput[];
  connections: PluginConnectionInput[];
  flows: PluginFlowInput[];
}

export function toGraph(read: CalmRead, anchor: { x: number; y: number }): CalmGraph {
  const nodeTypes = new Map<string, string>();
  for (const node of read.nodes) {
    const id = asString(node["unique-id"]);
    if (id) nodeTypes.set(id, asString(node["node-type"]) ?? "service");
  }

  // Containment: the first container of a node wins; a link that would close a loop is dropped.
  const parentOf = new Map<string, string>();
  const reaches = (from: string, target: string): boolean => {
    for (
      let at: string | undefined = from, hops = 0;
      at && hops < 1000;
      at = parentOf.get(at), hops += 1
    ) {
      if (at === target) return true;
    }
    return false;
  };
  for (const relationship of read.relationships) {
    const ends = endsOf(relationship);
    if (!ends || (ends.kind !== "deployed-in" && ends.kind !== "composed-of") || !ends.from)
      continue;
    for (const child of ends.to) {
      if (!nodeTypes.has(child) || !nodeTypes.has(ends.from) || parentOf.has(child)) continue;
      if (child === ends.from || reaches(ends.from, child)) continue;
      parentOf.set(child, ends.from);
    }
  }
  const containers = new Set(parentOf.values());

  const components: PluginComponentInput[] = [];
  for (const node of read.nodes) {
    const id = asString(node["unique-id"]);
    if (!id) continue;
    const nodeType = nodeTypes.get(id)!;
    const description = describe(node);
    const parent = parentOf.get(id);
    const common = {
      key: id,
      name: asString(node.name) ?? id,
      ...(parent ? { parentKey: parent } : {}),
      ...(description ? { description } : {}),
      x: anchor.x,
      y: anchor.y,
    };
    if (containers.has(id)) {
      const boundaryType = boundaryFor(nodeType);
      components.push({ ...common, type: "panel", ...(boundaryType ? { boundaryType } : {}) });
      continue;
    }
    const element = leafFor(nodeType);
    components.push({
      ...common,
      type: element.type,
      ...(element.technology ? { technology: element.technology } : {}),
      ...(element.flowShape ? { flowShape: element.flowShape } : {}),
    });
  }

  const connections: PluginConnectionInput[] = [];
  /** A relationship's connection keys: `interacts` with many nodes makes one per node. */
  const keysOf = new Map<string, string[]>();
  for (const relationship of read.relationships) {
    const id = asString(relationship["unique-id"]);
    const ends = endsOf(relationship);
    if (!id || !ends || (ends.kind !== "connects" && ends.kind !== "interacts") || !ends.from)
      continue;
    if (!nodeTypes.has(ends.from)) continue;
    const label = asString(relationship.description);
    const technology = asString(relationship.protocol);
    const targets = ends.to.filter((to) => nodeTypes.has(to));
    targets.forEach((target, index) => {
      const key = targets.length === 1 ? id : `${id}#${index + 1}`;
      connections.push({
        key,
        source: ends.from!,
        target,
        ...(label ? { label } : {}),
        ...(technology ? { technology } : {}),
        interaction: "sync",
      });
      keysOf.set(id, [...(keysOf.get(id) ?? []), key]);
    });
  }

  const flows: PluginFlowInput[] = [];
  read.flows.forEach((flow, flowIndex) => {
    const transitions = asArray(flow.transitions)
      .filter(isRecord)
      .map((transition, index) => ({ transition, index }))
      .filter(({ transition }) => keysOf.has(asString(transition["relationship-unique-id"]) ?? ""))
      .sort(
        (a, b) =>
          (Number(a.transition["sequence-number"]) || a.index) -
          (Number(b.transition["sequence-number"]) || b.index),
      );
    if (transitions.length === 0) return;
    const flowKey = asString(flow["unique-id"]) ?? `flow-${flowIndex + 1}`;
    const steps: PluginFlowStepInput[] = transitions.map(({ transition }, order) => {
      const relationship = asString(transition["relationship-unique-id"])!;
      const title = asString(transition.description);
      return {
        key: `${flowKey}-${order + 1}`,
        kind: "action",
        ...(title ? { title } : {}),
        connectionKey: keysOf.get(relationship)![0],
        ...(transition.direction === "destination-to-source"
          ? { payloadDirection: "response" as const }
          : {}),
        ...(order + 1 < transitions.length ? { next: `${flowKey}-${order + 2}` } : {}),
      };
    });
    const description = asString(flow.description);
    flows.push({
      name: asString(flow.name) ?? flowKey,
      ...(description ? { description } : {}),
      entryKey: steps[0].key,
      steps,
    });
  });

  return { components, connections, flows };
}
