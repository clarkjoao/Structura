import type {
  KindEdgeInput,
  KindEdit,
  KindNodeInput,
} from "@/features/diagram/model/kind-edit.types";
import { getCachedCanvasSnapshot } from "@/features/diagram/utils/snapshot-cache";
import type { DiagramModel } from "@/features/diagram/model/diagram.types";
import type {
  KindCommandContext,
  KindContext,
  KindTextBuild,
  KindTextCapture,
  KindTextError,
} from "../kind.types";
import { domainOf, patternOf, readContextMap } from "./context-map.model";

/**
 * The context map as text, one line each:
 *
 *   Orders [Sales]                       a bounded context, with its domain
 *   Orders -> Billing : Customer/Supplier   upstream -> downstream : pattern
 *   Orders <-> Inventory : Partnership   a pattern with no upstream
 *
 * A context a relationship names is declared by it. Patterns are recognised in English and
 * Portuguese, and by their usual abbreviation (ACL, OHS, PL, SK, CF, CS).
 */

const DECLARATION = /^(.+?)\s*\[([^\]]+)\]$/;
const RELATION = /^(.+?)\s*(<->|->)\s*(.+?)\s*:\s*(.+)$/;

const PANEL_W = 300;
const PANEL_H = 180;
const GAP = 80;
const COLUMNS = 3;

/** Where the nth new context goes: a grid below what is there. */
export function contextSlot(index: number, top: number): { x: number; y: number } {
  return {
    x: (index % COLUMNS) * (PANEL_W + GAP),
    y: top + Math.floor(index / COLUMNS) * (PANEL_H + GAP),
  };
}

/** The lowest edge of the top-level elements, so new contexts land below them. */
export function bottomOf(diagram: DiagramModel): number {
  const { nodeLayouts, components } = getCachedCanvasSnapshot(diagram);
  let bottom = -GAP;
  for (const component of Object.values(components)) {
    if (component.parentId !== null) continue;
    const layout = nodeLayouts[component.id];
    if (layout) bottom = Math.max(bottom, layout.y + (layout.height ?? PANEL_H));
  }
  return bottom + GAP;
}

export function contextNode(
  key: string,
  name: string,
  slot: { x: number; y: number },
  domain?: string,
): KindNodeInput {
  return {
    key,
    type: "panel",
    name,
    parent: null,
    boundaryType: "bounded-context",
    ...(domain ? { domain } : {}),
    x: slot.x,
    y: slot.y,
    width: PANEL_W,
    height: PANEL_H,
  };
}

function build(
  ctx: KindCommandContext,
  text: string,
): KindTextBuild | { errors: KindTextError[] } | { refused: { key: string } } {
  const reading = readContextMap(ctx.diagram);
  const errors: KindTextError[] = [];
  const byName = new Map(reading.contexts.map((c) => [c.name.trim().toLowerCase(), c.id]));
  const add: KindNodeInput[] = [];
  const update: NonNullable<KindEdit["update"]> = [];
  const connect: KindEdgeInput[] = [];
  const top = bottomOf(ctx.diagram);

  /** A context by name: the one in the diagram, one this text declared, or a new one. */
  const resolve = (name: string, domain?: string): string => {
    const key = name.trim().toLowerCase();
    const known = byName.get(key);
    if (known) {
      if (domain) {
        const existing = reading.components[known];
        if (existing && domainOf(existing) !== domain) update.push({ id: known, domain });
      }
      return known;
    }
    const id = `ctx-${add.length + 1}`;
    add.push(contextNode(id, name.trim(), contextSlot(add.length, top), domain));
    byName.set(key, id);
    return id;
  };

  const lines = text.split(/\r?\n/);
  const written = new Set(
    reading.relations.map(
      (r) => `${r.connection.sourceId}>${r.connection.targetId}:${r.connection.label}`,
    ),
  );
  lines.forEach((raw, index) => {
    const line = index + 1;
    const content = raw.trim();
    if (!content || content.startsWith("#")) return;
    const relation = RELATION.exec(content);
    if (relation) {
      const [, left, arrow, right, label] = relation;
      const pattern = patternOf(label);
      if (!pattern) {
        errors.push({
          line,
          message: { key: "diagramKinds.contextMap.errors.unknownPattern" },
          values: { pattern: label.trim() },
        });
        return;
      }
      if (pattern.directed && arrow === "<->") {
        errors.push({
          line,
          message: { key: "diagramKinds.contextMap.errors.needsDirection" },
          values: { pattern: label.trim() },
        });
        return;
      }
      const source = resolve(left);
      const target = resolve(right);
      if (source === target) {
        errors.push({ line, message: { key: "diagramKinds.contextMap.errors.selfRelation" } });
        return;
      }
      const signature = `${source}>${target}:${label.trim()}`;
      if (written.has(signature)) return;
      written.add(signature);
      connect.push({ source, target, label: label.trim() });
      return;
    }
    const declaration = DECLARATION.exec(content);
    if (declaration) {
      resolve(declaration[1], declaration[2].trim());
      return;
    }
    if (/->|<->|:/.test(content)) {
      errors.push({
        line,
        message: { key: "diagramKinds.contextMap.errors.unreadLine" },
        values: { text: content },
      });
      return;
    }
    resolve(content);
  });

  if (errors.length > 0) return { errors };
  const nodeCount = add.length;
  if (nodeCount === 0 && connect.length === 0 && update.length === 0) {
    return { refused: { key: "diagramKinds.contextMap.errors.nothingToAdd" } };
  }
  return {
    edit: {
      ...(add.length > 0 ? { add } : {}),
      ...(update.length > 0 ? { update } : {}),
      ...(connect.length > 0 ? { connect } : {}),
    },
    ...(add[0] ? { select: add[0].key } : {}),
    summary: { key: "diagramKinds.contextMap.summary" },
    summaryValues: { contexts: nodeCount, relations: connect.length },
    nodeCount,
  };
}

/** The map written back in the same format: contexts first, then each relationship. */
export function serializeContextMap(diagram: DiagramModel, _ctx: KindContext): string {
  const { contexts, relations } = readContextMap(diagram);
  const out: string[] = contexts.map((context) => {
    const domain = domainOf(context);
    return domain ? `${context.name} [${domain}]` : context.name;
  });
  if (relations.length > 0) out.push("");
  for (const { connection, from, to, pattern } of relations) {
    const arrow = pattern && !pattern.directed ? "<->" : "->";
    out.push(`${from.name} ${arrow} ${to.name} : ${connection.label?.trim() || ""}`.trimEnd());
  }
  return out.join("\n");
}

export const contextMapTextCapture: KindTextCapture = {
  build,
  serialize: serializeContextMap,
  syntax: { key: "diagramKinds.contextMap.syntax" },
  placeholder: { key: "diagramKinds.contextMap.placeholder" },
};
