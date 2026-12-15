import { asString, endsOf, type CalmNode, type CalmRelationship } from "./model";
import type { CalmRead } from "./read";

/**
 * C4 views of a CALM architecture (https://calm.finos.org/extensions/c4): the same JSON read at
 * the level of Context (the people and systems), Container (what is inside one system) or
 * Component (what is inside one container). The architecture is never changed; a view is a
 * smaller CALM read with the same vocabulary, so it is drawn by the importer as any other.
 *
 * The default C4 mapping: `actor` a person, `system` a software system, `service` / `database` /
 * `webclient` / `data-asset` / `ldap` a container; `ecosystem` (an enterprise boundary) and
 * `network` (a deployment node) are skipped, their children taking the nearest ancestor of
 * another kind. A node type the mapping does not name is a system when it is top level and a
 * container below. Only `composed-of` builds the hierarchy (`deployed-in` is for deployment).
 * Containers with no system above them sit in one implicit system. Relationships between nodes
 * that a level hides are lifted to the nearest ancestor it shows, and several that become one
 * are drawn as one.
 */

export type ViewLevel = "all" | "context" | "container" | "component";
export const VIEW_LEVELS: readonly ViewLevel[] = ["all", "context", "container", "component"];

export interface CalmView {
  level: ViewLevel;
  /** The system (Container) or container (Component) whose insides are drawn. */
  scope?: string;
}

export interface ScopeOption {
  id: string;
  name: string;
}

export interface ViewResult {
  read: CalmRead;
  /** The scope drawn: the one asked for when it fits the level, else the first that does. */
  scope?: string;
  /** What each level can be scoped to (empty: the level has nothing to open). */
  scopes: { container: ScopeOption[]; component: ScopeOption[] };
}

/** The key of the system that holds containers no system holds. */
export const IMPLICIT_SYSTEM = "__implicit-system__";

type Kind = "person" | "system" | "container" | "skipped";

const MAPPED: Record<string, Kind> = {
  actor: "person",
  system: "system",
  service: "container",
  database: "container",
  webclient: "container",
  "data-asset": "container",
  ldap: "container",
  ecosystem: "skipped",
  network: "skipped",
};

interface Entry {
  id: string;
  node: CalmNode;
  type: string;
}

export function viewOf(read: CalmRead, view: CalmView, implicitName = "System"): ViewResult {
  const none = { container: [], component: [] };
  if (view.level === "all") return { read, scopes: none };

  const entries = new Map<string, Entry>();
  for (const node of read.nodes) {
    const id = asString(node["unique-id"]);
    if (id && !entries.has(id)) {
      entries.set(id, { id, node, type: asString(node["node-type"]) ?? "service" });
    }
  }

  // Containment from `composed-of`: the first holder wins, a link that closes a loop is dropped.
  const holder = new Map<string, string>();
  const reaches = (from: string, target: string): boolean => {
    for (let at: string | undefined = from, hops = 0; at && hops < 1000; hops += 1) {
      if (at === target) return true;
      at = holder.get(at);
    }
    return false;
  };
  for (const relationship of read.relationships) {
    const ends = endsOf(relationship);
    if (ends?.kind !== "composed-of" || !ends.from || !entries.has(ends.from)) continue;
    for (const child of ends.to) {
      if (!entries.has(child) || holder.has(child) || child === ends.from) continue;
      if (reaches(ends.from, child)) continue;
      holder.set(child, ends.from);
    }
  }

  const kindOf = (entry: Entry): Kind => {
    const mapped = MAPPED[entry.type];
    if (mapped) return mapped;
    return holder.has(entry.id) ? "container" : "system";
  };

  /** The nearest ancestor that is not skipped, or undefined at the top. */
  const parentOf = (id: string): string | undefined => {
    for (let at = holder.get(id), hops = 0; at && hops < 1000; at = holder.get(at), hops += 1) {
      if (kindOf(entries.get(at)!) !== "skipped") return at;
    }
    return undefined;
  };

  const shown = [...entries.values()].filter((entry) => kindOf(entry) !== "skipped");
  const hasOrphans = shown.some((entry) => {
    const kind = kindOf(entry);
    return kind === "container" && !parentOf(entry.id);
  });
  /** A node's parent in the C4 tree: its ancestor, else the implicit system for a bare container. */
  const treeParent = (entry: Entry): string | undefined => {
    const parent = parentOf(entry.id);
    if (parent) return parent;
    return kindOf(entry) === "container" ? IMPLICIT_SYSTEM : undefined;
  };

  const children = new Map<string, Entry[]>();
  for (const entry of shown) {
    const parent = treeParent(entry);
    if (parent) children.set(parent, [...(children.get(parent) ?? []), entry]);
  }
  const roots = shown.filter((entry) => !treeParent(entry));
  const implicit: Entry = {
    id: IMPLICIT_SYSTEM,
    node: { "unique-id": IMPLICIT_SYSTEM, "node-type": "system", name: implicitName },
    type: "system",
  };
  const top: Entry[] = hasOrphans ? [...roots, implicit] : roots;

  const option = (entry: Entry): ScopeOption => ({
    id: entry.id,
    name: asString(entry.node.name) ?? entry.id,
  });
  const systems = top.filter((entry) => kindOf(entry) !== "person" && children.has(entry.id));
  const containers = systems.flatMap((system) =>
    (children.get(system.id) ?? []).filter((entry) => children.has(entry.id)),
  );
  const scopes = { container: systems.map(option), component: containers.map(option) };

  // The nodes the level opens: the scope, and for Component the system that holds it.
  const options =
    view.level === "container" ? systems : view.level === "component" ? containers : [];
  const scope =
    view.level === "context"
      ? undefined
      : (options.find((entry) => entry.id === view.scope) ?? options[0])?.id;
  const chain: string[] = [];
  for (let at = scope; at; at = at === IMPLICIT_SYSTEM ? undefined : treeParent(entries.get(at)!)) {
    chain.unshift(at);
    if (at === IMPLICIT_SYSTEM) break;
  }

  const byId = new Map<string, Entry>([[IMPLICIT_SYSTEM, implicit]]);
  for (const entry of shown) byId.set(entry.id, entry);

  // What is drawn: the top level, with each opened node replaced by what it holds.
  const drawn = new Set<string>(top.map((entry) => entry.id));
  for (const opened of chain) {
    for (const child of children.get(opened) ?? []) drawn.add(child.id);
  }
  /** Opened nodes stay as the panels their insides sit in; the rest are the elements. */
  const panels = new Set(chain);

  /** The drawn node that stands for `id`: itself, or its nearest ancestor that is drawn. */
  const stand = (id: string): string | undefined => {
    const first = entries.get(id);
    if (!first) return undefined;
    let at: string | undefined = kindOf(first) === "skipped" ? parentOf(id) : id;
    for (let hops = 0; at && hops < 1000; hops += 1) {
      if (drawn.has(at)) return at;
      const entry = byId.get(at);
      at = entry ? treeParent(entry) : undefined;
    }
    return undefined;
  };

  const nodes: CalmNode[] = [...drawn].map((id) => byId.get(id)!.node);
  const relationships: CalmRelationship[] = [];
  for (const opened of chain) {
    relationships.push({
      "unique-id": `${opened}-composed-of`,
      "relationship-type": {
        "composed-of": {
          container: opened,
          nodes: (children.get(opened) ?? []).map((child) => child.id),
        },
      },
    });
  }

  // `connects` and `interacts`, lifted; those that end on one pair become one.
  const lifted = new Map<
    string,
    { from: string; to: string; labels: Set<string>; protocols: Set<string>; count: number }
  >();
  const lift = (from: string | undefined, to: string, relationship: CalmRelationship) => {
    const source = from ? stand(from) : undefined;
    const target = stand(to);
    if (!source || !target || source === target) return;
    // An opened node holds its insides: an arrow to it from outside is not a second arrow.
    if (panels.has(source) && panels.has(target)) return;
    const key = `${source}\u0000${target}`;
    const entry = lifted.get(key) ?? {
      from: source,
      to: target,
      labels: new Set<string>(),
      protocols: new Set<string>(),
      count: 0,
    };
    const label = asString(relationship.description);
    const protocol = asString(relationship.protocol);
    if (label) entry.labels.add(label);
    if (protocol) entry.protocols.add(protocol);
    entry.count += 1;
    lifted.set(key, entry);
  };
  for (const relationship of read.relationships) {
    const ends = endsOf(relationship);
    if (!ends || (ends.kind !== "connects" && ends.kind !== "interacts")) continue;
    for (const to of ends.to) lift(ends.from, to, relationship);
  }
  let index = 0;
  for (const { from, to, labels, protocols, count } of lifted.values()) {
    index += 1;
    relationships.push({
      "unique-id": `view-${index}`,
      // One relationship keeps what it said; several on a pair keep what they share.
      ...(count === 1 && labels.size === 1 ? { description: [...labels][0] } : {}),
      ...(protocols.size === 1 ? { protocol: [...protocols][0] } : {}),
      "relationship-type": {
        connects: { source: { node: from }, destination: { node: to } },
      },
    });
  }

  return {
    read: { doc: read.doc, nodes, relationships, flows: [], problems: read.problems },
    ...(scope ? { scope } : {}),
    scopes,
  };
}

/**
 * The levels this JSON can show: a level is offered only when the architecture has what it reads
 * (Container with no system that holds anything would draw nothing). CALM has no marker in the JSON
 * that switches the C4 lens on — it is a lens over an unchanged architecture — so the content decides.
 */
export function availableViews(
  read: CalmRead,
): Record<"context" | "container" | "component", boolean> {
  const { scopes } = viewOf(read, { level: "container" });
  const anyNode = read.nodes.some(
    (node) =>
      !!asString(node["unique-id"]) &&
      MAPPED[asString(node["node-type"]) ?? "service"] !== "skipped",
  );
  return {
    context: anyNode,
    container: scopes.container.length > 0,
    component: scopes.component.length > 0,
  };
}
