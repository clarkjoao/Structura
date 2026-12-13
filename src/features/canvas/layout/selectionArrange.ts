import type { Component } from "@/features/diagram/model/component.types";
import type { Connection } from "@/features/diagram/model/connection.types";
import type { NodeLayout } from "@/features/diagram/model/layout.types";
import type { DiagramDirection } from "@/features/diagram/model/diagram.types";
import type { DiagramLayoutSettings } from "@/features/diagram/model/layout-settings";
import { selectionRoots } from "@/features/diagram/utils/alignment";
import { planDiagramAutoLayout, type DiagramAutoLayoutPlan } from "./autoLayoutDiagram";
import { shiftDownToClear } from "./holdInPlace";

/**
 * Arranges only the selected elements and holds the rest still.
 *
 * The selection is laid out on its own — the connections between its members, nothing else —
 * and the result is anchored where the selection's top-left corner was, so it stays where the
 * author put it instead of jumping to wherever a whole-diagram layout would place it. If the
 * block then lands on something that was not selected, the whole block slides down until it
 * clears it. Everything outside the selection keeps its place; the routes of the edges that
 * leave the selection were drawn for places its members no longer have, and the caller resets
 * them (`edgesLeaving`).
 */

export type SelectionArrangeRefusal = "tooFew" | "mixedParents";

export interface SelectionArrangeInput {
  components: Record<string, Component>;
  connections: readonly Connection[];
  nodeLayouts: Record<string, NodeLayout>;
  measured?: ReadonlyMap<string, { width: number; height: number }>;
  natural?: ReadonlyMap<string, { width: number; height: number }>;
  settings?: DiagramLayoutSettings;
  direction?: DiagramDirection;
  selectedIds: readonly string[];
}

export interface SelectionArrangePlan {
  plan: DiagramAutoLayoutPlan;
  /** Everything that was arranged: the selected elements and what is inside them. */
  movedIds: ReadonlySet<string>;
  /** Connections with one end in the selection and one outside, whose routes are stale. */
  edgesLeaving: readonly string[];
}

export async function planSelectionArrange(
  input: SelectionArrangeInput,
): Promise<SelectionArrangePlan | SelectionArrangeRefusal> {
  const { components, nodeLayouts } = input;
  const parentOf = (id: string) => components[id]?.parentId ?? null;
  const known = input.selectedIds.filter((id) => components[id] && nodeLayouts[id]);
  const roots = selectionRoots(known, parentOf);
  if (roots.length < 2) return "tooFew";
  const parentId = parentOf(roots[0]!);
  if (roots.some((id) => parentOf(id) !== parentId)) return "mixedParents";

  // The selection and everything inside it; the roots become the layout's roots.
  const inside = new Set<string>(roots);
  let grew = true;
  while (grew) {
    grew = false;
    for (const component of Object.values(components)) {
      if (!inside.has(component.id) && component.parentId && inside.has(component.parentId)) {
        inside.add(component.id);
        grew = true;
      }
    }
  }
  const subset: Record<string, Component> = {};
  for (const id of inside) {
    const component = components[id]!;
    subset[id] = roots.includes(id) ? ({ ...component, parentId: null } as Component) : component;
  }
  const connections = input.connections.filter(
    (connection) => inside.has(connection.sourceId) && inside.has(connection.targetId),
  );

  const anchor = {
    x: Math.min(...roots.map((id) => nodeLayouts[id]!.x)),
    y: Math.min(...roots.map((id) => nodeLayouts[id]!.y)),
  };
  const laidOut = await planDiagramAutoLayout({
    components: subset,
    connections,
    nodeLayouts,
    ...(input.measured ? { measured: input.measured } : {}),
    ...(input.natural ? { natural: input.natural } : {}),
    autoRefs: false,
    offset: anchor,
    ...(input.settings ? { settings: input.settings } : {}),
    ...(input.direction ? { direction: input.direction } : {}),
  });

  // ELK keeps its own margin, so the block's corner is not the offset: put the corner on the anchor.
  const rootLayouts = laidOut.layouts.filter((layout) => roots.includes(layout.elementId));
  const toAnchor = {
    x: anchor.x - Math.min(...rootLayouts.map((layout) => layout.x)),
    y: anchor.y - Math.min(...rootLayouts.map((layout) => layout.y)),
  };
  const plan: DiagramAutoLayoutPlan = {
    ...laidOut,
    offset: { x: laidOut.offset.x + toAnchor.x, y: laidOut.offset.y + toAnchor.y },
    layouts: laidOut.layouts.map((layout) =>
      roots.includes(layout.elementId)
        ? { ...layout, x: layout.x + toAnchor.x, y: layout.y + toAnchor.y }
        : layout,
    ),
  };

  // Where the block would land, against what sits next to it in the same container.
  const sizeOf = (id: string) => {
    const node = plan.graph.nodes.find((candidate) => candidate.id === id);
    const layout = plan.layouts.find((candidate) => candidate.elementId === id);
    return {
      width: layout?.width ?? node?.width ?? 0,
      height: layout?.height ?? node?.height ?? 0,
    };
  };
  const block = plan.layouts
    .filter((layout) => roots.includes(layout.elementId))
    .map((layout) => ({ x: layout.x, y: layout.y, ...sizeOf(layout.elementId) }));
  const obstacles = Object.values(components)
    .filter((component) => component.parentId === parentId && !inside.has(component.id))
    .flatMap((component) => {
      const layout = nodeLayouts[component.id];
      if (!layout) return [];
      const size = input.measured?.get(component.id) ??
        input.natural?.get(component.id) ?? {
          width: layout.width ?? 0,
          height: layout.height ?? 0,
        };
      return [{ x: layout.x, y: layout.y, ...size }];
    });
  const dy = shiftDownToClear(block, obstacles);

  const shifted: DiagramAutoLayoutPlan =
    dy === 0
      ? plan
      : {
          ...plan,
          offset: { x: plan.offset.x, y: plan.offset.y + dy },
          layouts: plan.layouts.map((layout) =>
            roots.includes(layout.elementId) ? { ...layout, y: layout.y + dy } : layout,
          ),
        };
  const edgesLeaving = input.connections
    .filter((connection) => inside.has(connection.sourceId) !== inside.has(connection.targetId))
    .map((connection) => connection.id);
  return { plan: shifted, movedIds: inside, edgesLeaving };
}
