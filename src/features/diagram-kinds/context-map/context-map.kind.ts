import type { DiagramModel } from "@/features/diagram/model/diagram.types";
import type { DiagramKindDescriptor, KindArrangement, KindMarker } from "../kind.types";
import { CONTEXT_MAP_KIND_ID, isContext, readContextMap } from "./context-map.model";
import { bottomOf, contextNode, contextSlot, contextMapTextCapture } from "./context-map.text";

/** The quiet check: a relationship between two contexts that names no pattern. */
function contextMapChecks(diagram: Parameters<typeof readContextMap>[0]): KindMarker[] {
  return readContextMap(diagram)
    .relations.filter((relation) => relation.pattern === null)
    .map(({ connection }) => ({
      code: "noPattern",
      elementId: connection.id,
      onConnection: true,
      message: { key: "diagramKinds.contextMap.checks.noPattern" },
    }));
}

const BOX_W = 300;
const BOX_H = 180;

/**
 * Upstream on the left, downstream on the right: each context's column is the longest chain of
 * relationships leading to it (a relationship that would close a loop is left out of the count),
 * and contexts of a column are stacked by name. A relationship with no direction (a partnership)
 * counts as written. Contexts nothing relates to go in the first column.
 */
async function arrangeContextMap(
  diagram: DiagramModel,
  _ctx: unknown,
  layout: {
    measured: Readonly<Record<string, { width: number; height: number }>>;
    gaps: { layer: number; node: number };
  },
): Promise<KindArrangement> {
  const { contexts, relations } = readContextMap(diagram);
  const incoming = new Map<string, string[]>();
  for (const { from, to } of relations) {
    incoming.set(to.id, [...(incoming.get(to.id) ?? []), from.id]);
  }
  const column = new Map<string, number>();
  const visiting = new Set<string>();
  const columnOf = (id: string): number => {
    const known = column.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const value = Math.max(
      -1,
      ...(incoming.get(id) ?? []).filter((from) => !visiting.has(from)).map(columnOf),
    );
    visiting.delete(id);
    column.set(id, value + 1);
    return value + 1;
  };
  for (const context of contexts) columnOf(context.id);
  const size = (id: string) => layout.measured[id] ?? { width: BOX_W, height: BOX_H };
  const columns = new Map<number, typeof contexts>();
  for (const context of contexts) {
    const at = column.get(context.id) ?? 0;
    columns.set(at, [...(columns.get(at) ?? []), context]);
  }
  const layouts: KindArrangement["layouts"] = [];
  const widest = Math.max(BOX_W, ...contexts.map((c) => size(c.id).width));
  for (const [at, members] of [...columns].sort((a, b) => a[0] - b[0])) {
    let y = 0;
    for (const context of members.sort((a, b) => a.name.localeCompare(b.name))) {
      const { height } = size(context.id);
      layouts.push({ elementId: context.id, x: at * (widest + layout.gaps.layer), y });
      y += height + layout.gaps.node;
    }
  }
  return { layouts };
}

/**
 * The context-map kind (ADR-0014): DDD bounded contexts and how they relate. A context is a
 * bounded-context panel (or an external system); a relationship is a connection whose label is
 * one of the patterns, upstream → downstream where the pattern has a direction. The text
 * format, the arrangement (upstream to the left), the quiet check and the palette are the kind;
 * the picture is the ordinary diagram.
 */
export const contextMapKind: DiagramKindDescriptor = {
  id: CONTEXT_MAP_KIND_ID,
  label: { key: "diagramKinds.contextMap.label" },
  description: { key: "diagramKinds.contextMap.description" },
  returnLabel: { key: "diagramKinds.contextMap.return" },
  creatable: true,
  elements: [
    {
      type: "panel",
      label: { key: "diagramKinds.contextMap.boundedContext" },
      primary: true,
    },
    { type: "system", label: { key: "diagramKinds.contextMap.externalSystem" }, primary: true },
  ],
  interaction: {
    nodesDraggable: false,
    resizable: false,
    arrangeModeChoice: false,
    recordFlows: false,
    references: false,
  },
  create: (ctx) => ({
    edit: {
      add: [
        contextNode("ctx-1", ctx.t("diagramKinds.contextMap.starter.upstream"), contextSlot(0, 0)),
        contextNode(
          "ctx-2",
          ctx.t("diagramKinds.contextMap.starter.downstream"),
          contextSlot(1, 0),
        ),
      ],
      connect: [
        {
          source: "ctx-1",
          target: "ctx-2",
          label: ctx.t("diagramKinds.contextMap.patterns.customer-supplier"),
        },
      ],
    },
    select: "ctx-1",
  }),
  // Any diagram can be edited freehand and come back: contexts and relationships are only elements.
  conforms: () => [],
  arrange: arrangeContextMap,
  checks: contextMapChecks,
  textCapture: contextMapTextCapture,
  insert: (ctx, element) => {
    const reading = readContextMap(ctx.diagram);
    const slot = contextSlot(reading.contexts.length, bottomOf(ctx.diagram));
    if (element.type === "system") {
      const name = ctx.t("diagramKinds.contextMap.newSystem", { n: reading.contexts.length + 1 });
      return {
        edit: {
          add: [{ key: "new", type: "system", name, parent: null, x: slot.x, y: slot.y }],
        },
        select: "new",
      };
    }
    const name = ctx.t("diagramKinds.contextMap.newContext", { n: reading.contexts.length + 1 });
    return { edit: { add: [contextNode("new", name, slot)] }, select: "new" };
  },
  isAnnotation: (component) => !isContext(component),
};
