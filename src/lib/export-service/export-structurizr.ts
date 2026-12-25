import type { Component, Connection, Diagram } from "@/features/diagram";
import type { C4Component } from "@/features/diagram/model/component.types";
import { diagramWithResolvedScene } from "@/features/diagram/utils";

/**
 * Structurizr DSL export: `workspace { model { … } views { … } }` for the C4 subset (people,
 * software systems, containers, components and the relationships between them).
 *
 * Everything else on the canvas (panels, notes, cloud icons, …) has no Structurizr meaning and is
 * left out; a leading comment says how many elements were. Structurizr nests containers in a
 * system and components in a container, so a container with no system above it (and a component
 * with no container above it) is placed under a synthetic parent rather than dropped.
 */

type C4Kind = "person" | "system" | "container" | "component";

const C4_KINDS: ReadonlySet<string> = new Set(["person", "system", "container", "component"]);

const DSL_KEYWORD: Record<C4Kind, string> = {
  person: "person",
  system: "softwareSystem",
  container: "container",
  component: "component",
};

const UNASSIGNED = "Unassigned";

const INDENT = "    ";

function isC4(component: Component): component is C4Component {
  return C4_KINDS.has(component.type);
}

function asC4(component: Component): C4Component | null {
  return isC4(component) ? component : null;
}

/** A quoted DSL string: quotes escaped, line breaks flattened (a DSL string is one line). */
export function dslString(value: string | undefined): string {
  const flat = (value ?? "").replace(/\s*[\r\n]+\s*/g, " ").trim();
  return `"${flat.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

interface Node {
  kind: C4Kind;
  name: string;
  description: string;
  technology: string;
  tags: string[];
  ident: string;
  children: Node[];
}

function identifierFor(name: string, used: Set<string>): string {
  const base = name.replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "element";
  const start = /^[0-9]/.test(base) ? `e_${base}` : base;
  let ident = start;
  for (let n = 2; used.has(ident); n++) ident = `${start}_${n}`;
  used.add(ident);
  return ident;
}

function makeNode(
  component: C4Component | null,
  kind: C4Kind,
  name: string,
  used: Set<string>,
): Node {
  return {
    kind,
    name,
    description: component?.description ?? "",
    technology: kind === "container" || kind === "component" ? (component?.technology ?? "") : "",
    tags: component?.tags ?? [],
    ident: identifierFor(name, used),
    children: [],
  };
}

/** The nearest ancestor (through panels, groups, …) that is a C4 element. */
function c4Ancestor(component: Component, all: Record<string, Component>): C4Component | null {
  const seen = new Set<string>();
  let parentId = component.parentId;
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = all[parentId];
    if (!parent) return null;
    const c4 = asC4(parent);
    if (c4) return c4;
    parentId = parent.parentId;
  }
  return null;
}

interface Tree {
  roots: Node[];
  byId: Map<string, Node>;
  omitted: number;
}

function buildTree(components: Record<string, Component>): Tree {
  const used = new Set<string>();
  const byId = new Map<string, Node>();
  const c4 = Object.values(components).filter(isC4);
  const omitted = Object.keys(components).length - c4.length;

  for (const component of c4) {
    byId.set(component.id, makeNode(component, component.type, component.name, used));
  }

  const roots: Node[] = [];
  let unassignedSystem: Node | null = null;
  const unassignedContainerOf = new Map<Node, Node>();

  const systemFallback = (): Node => {
    if (!unassignedSystem) {
      unassignedSystem = makeNode(null, "system", UNASSIGNED, used);
      roots.push(unassignedSystem);
    }
    return unassignedSystem;
  };

  for (const component of c4) {
    const node = byId.get(component.id);
    if (!node) continue;
    const ancestor = c4Ancestor(component, components);
    const parentNode = ancestor ? (byId.get(ancestor.id) ?? null) : null;

    if (node.kind === "person" || node.kind === "system") {
      roots.push(node);
    } else if (node.kind === "container") {
      // Only a system can hold a container.
      (parentNode?.kind === "system" ? parentNode : systemFallback()).children.push(node);
    } else if (parentNode?.kind === "container") {
      parentNode.children.push(node);
    } else {
      // A component needs a container: the system above it if any, else the synthetic one.
      const system = parentNode?.kind === "system" ? parentNode : systemFallback();
      let holder = unassignedContainerOf.get(system);
      if (!holder) {
        holder = makeNode(null, "container", UNASSIGNED, used);
        system.children.push(holder);
        unassignedContainerOf.set(system, holder);
      }
      holder.children.push(node);
    }
  }
  return { roots, byId, omitted };
}

function* walk(nodes: Node[]): Generator<Node> {
  for (const node of nodes) {
    yield node;
    yield* walk(node.children);
  }
}

function ancestorsOf(node: Node, parentOf: Map<Node, Node>): Set<Node> {
  const set = new Set<Node>();
  for (let p = parentOf.get(node); p; p = parentOf.get(p)) set.add(p);
  return set;
}

function elementLine(node: Node, depth: number): string {
  const hasTech = node.kind === "container" || node.kind === "component";
  const args = [dslString(node.name), dslString(node.description)];
  if (hasTech) args.push(dslString(node.technology));
  if (node.tags.length > 0) {
    args.push(dslString(node.tags.join(",")));
  } else {
    // Trailing empty optional arguments add nothing.
    while (args.length > 2 && args[args.length - 1] === '""') args.pop();
  }
  return `${INDENT.repeat(depth)}${node.ident} = ${DSL_KEYWORD[node.kind]} ${args.join(" ")}`;
}

function emitElement(node: Node, depth: number, out: string[]): void {
  const head = elementLine(node, depth);
  if (node.children.length === 0) {
    out.push(head);
    return;
  }
  out.push(`${head} {`);
  for (const child of node.children) emitElement(child, depth + 1, out);
  out.push(`${INDENT.repeat(depth)}}`);
}

interface Relationship {
  from: Node;
  to: Node;
  description: string;
  technology: string;
}

function relationshipsOf(
  connections: Record<string, Connection>,
  tree: Tree,
  parentOf: Map<Node, Node>,
): { relationships: Relationship[]; dropped: number } {
  const relationships: Relationship[] = [];
  let dropped = 0;
  for (const connection of Object.values(connections)) {
    const a = tree.byId.get(connection.sourceId);
    const b = tree.byId.get(connection.targetId);
    if (!a || !b || a === b) {
      dropped++;
      continue;
    }
    // "backward" has the arrowhead at the source: the data goes from target to source.
    const backward = connection.direction === "backward" || connection.direction === "reverse";
    const [from, to] = backward ? [b, a] : [a, b];
    // Structurizr refuses a relationship between an element and its own ancestor.
    if (ancestorsOf(from, parentOf).has(to) || ancestorsOf(to, parentOf).has(from)) {
      dropped++;
      continue;
    }
    relationships.push({
      from,
      to,
      description: connection.label || connection.description || "",
      technology: connection.technology ?? "",
    });
  }
  return { relationships, dropped };
}

function relationshipLine(r: Relationship, depth: number): string {
  const args = [dslString(r.description)];
  if (r.technology) args.push(dslString(r.technology));
  return `${INDENT.repeat(depth)}${r.from.ident} -> ${r.to.ident} ${args.join(" ")}`;
}

function viewBlock(head: string): string[] {
  const pad = INDENT.repeat(2);
  const inner = INDENT.repeat(3);
  return [`${pad}${head} {`, `${inner}include *`, `${inner}autoLayout`, `${pad}}`];
}

function viewsBlock(roots: Node[]): string[] {
  const out: string[] = [`${INDENT}views {`];
  const all = [...walk(roots)];

  if (all.some((n) => n.kind === "person" || n.kind === "system")) {
    out.push(...viewBlock('systemLandscape "SystemLandscape"'));
  }
  for (const node of all) {
    if (node.kind === "system") {
      out.push(...viewBlock(`systemContext ${node.ident} "${node.ident}_Context"`));
      if (node.children.some((c) => c.kind === "container")) {
        out.push(...viewBlock(`container ${node.ident} "${node.ident}_Containers"`));
      }
    } else if (node.kind === "container" && node.children.length > 0) {
      out.push(...viewBlock(`component ${node.ident} "${node.ident}_Components"`));
    }
  }
  out.push(`${INDENT}}`);
  return out;
}

export function exportStructurizr(diagram: Diagram): string {
  const resolved = diagramWithResolvedScene(diagram);
  const tree = buildTree(resolved.snapshot.components);

  const parentOf = new Map<Node, Node>();
  for (const node of walk(tree.roots)) {
    for (const child of node.children) parentOf.set(child, node);
  }

  const { relationships, dropped } = relationshipsOf(resolved.snapshot.connections, tree, parentOf);

  const out: string[] = [];
  if (tree.omitted > 0 || dropped > 0) {
    out.push(
      `// Left out: ${tree.omitted} element(s) with no C4 meaning in Structurizr,` +
        ` ${dropped} relationship(s) that cannot be expressed.`,
    );
  }
  out.push(`workspace ${dslString(diagram.name)} ${dslString(diagram.description)} {`, "");
  out.push(`${INDENT}model {`);
  for (const root of tree.roots) emitElement(root, 2, out);
  if (relationships.length > 0) {
    out.push("");
    for (const relationship of relationships) out.push(relationshipLine(relationship, 2));
  }
  out.push(`${INDENT}}`, "");
  out.push(...viewsBlock(tree.roots));
  out.push("}", "");
  return out.join("\n");
}
