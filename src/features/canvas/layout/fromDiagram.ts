// Leaf imports, not the `@/features/diagram` barrel: that barrel re-exports the
// Zustand store, and nothing on the layout path should drag the store into its
// import graph.
import {
  isPanelType,
  isDbTableType,
  isEndpointType,
  isTextType,
} from "@/features/diagram/model/component-type-constants";
import {
  DEFAULT_NODE_H,
  DEFAULT_NODE_W,
  PANEL_DEFAULT_H,
  PANEL_DEFAULT_W,
  panelTopInset,
} from "@/features/diagram/model/layout.constants";
import type { Component } from "@/features/diagram/model/component.types";
import type { Connection } from "@/features/diagram/model/connection.types";
import type { NodeLayout } from "@/features/diagram/model/layout.types";
import { computeApiGroupSize } from "@/features/diagram/utils/api-group-size";
import type { NodeHandleSpec } from "../nodes/node-types/handle-spec";
import type { LayoutGraph, LayoutNode } from "./contract";
import { edgeLabelBox } from "./edgeLabelBox";
import {
  isApiGroupComponent,
  isCodeElementComponent,
} from "@/features/diagram/model/component.guards";
import { CODE_ELEMENT_W, codeElementHeightFor } from "@/features/diagram/model/code-element-size";

export interface FromDiagramOptions {
  /**
   * Limit the graph to these components and everything nested under them.
   * Omitted, the whole diagram is laid out.
   */
  rootIds?: readonly string[];
  /** Sizes read off the rendered canvas, when the caller has them. */
  measured?: ReadonlyMap<string, { width: number; height: number }>;
  /**
   * Sizes that win over the stored ones: what a card holds when its laid-out floor is taken off
   * (`naturalCardSizes`). Arranging uses them so a height stored too tall is not kept.
   */
  natural?: ReadonlyMap<string, { width: number; height: number }>;
  /**
   * The handles a component renders (`handleSpecFor`), so a side drawn as one
   * point gets one port. Passed in rather than imported: the node registry
   * sits on the React side, and the layout path stays clear of it. Omitted,
   * every side has a slot per edge.
   */
  handleSpecFor?: (component: Component) => NodeHandleSpec;
}

/** The sides `spec` draws as one point, or `undefined` when there are none. */
function singlePortOf(spec: NodeHandleSpec): LayoutNode["singlePort"] {
  const incoming = spec.incoming === "shared" || spec.incoming === 1;
  const outgoing = spec.outgoing === 1;
  if (!incoming && !outgoing) return undefined;
  return {
    ...(incoming && { incoming: true as const }),
    ...(outgoing && { outgoing: true as const }),
  };
}

/**
 * The size to hand ELK for a component.
 *
 * A stored layout wins over a measured one, matching what the canvas draws: a
 * node the user resized keeps that size. A container's size barely matters —
 * ELK recomputes it from its children — but an empty one keeps whatever it is
 * given, which is why a panel falls back to the panel default rather than the
 * leaf default.
 */
// db-table height is computed from its column count, not from ELK's layout.
const DB_TABLE_FIXED_H = 32 + 22 + 20 + 2; // header + col-header + pad + border
const DB_TABLE_ROW_H = 24;
const DB_TABLE_MAX_W = 32 + 120 + 90 + 36 + 36 + 36 + 36 + 20;

function dbTableHeight(columns: Array<{ id: string }>): number {
  return DB_TABLE_FIXED_H + columns.length * DB_TABLE_ROW_H;
}

function countEndpointChildren(groupId: string, components: Record<string, Component>): number {
  let count = 0;
  for (const child of Object.values(components)) {
    if (child.parentId === groupId && isEndpointType(child.type)) count += 1;
  }
  return count;
}

/**
 * Layout node id for a connection end: grouped endpoints collapse onto their
 * api-group so ELK sees the relationships the canvas draws to route rows.
 */
function layoutEndpointId(
  componentId: string,
  components: Record<string, Component>,
  apiGroupIds: ReadonlySet<string>,
): string {
  const component = components[componentId];
  if (!component?.parentId) return componentId;
  if (apiGroupIds.has(component.parentId)) return component.parentId;
  return componentId;
}

/**
 * The size the layout gives an element: the stored one, else the measured one, else the default
 * for its type. Exported for `api.layout.place`, which sizes a plugin's elements the same way.
 */
export function layoutSizeOf(
  component: Component,
  nodeLayouts: Record<string, NodeLayout>,
  measured: FromDiagramOptions["measured"],
  components: Record<string, Component>,
): { width: number; height: number } {
  return sizeOf(component, nodeLayouts, measured, components);
}

function sizeOf(
  component: Component,
  nodeLayouts: Record<string, NodeLayout>,
  measured: FromDiagramOptions["measured"],
  components: Record<string, Component>,
): { width: number; height: number } {
  const stored = nodeLayouts[component.id];
  if (
    stored?.width !== undefined &&
    stored.height !== undefined &&
    stored.width > 0 &&
    stored.height > 0
  ) {
    return { width: stored.width, height: stored.height };
  }

  const measuredSize = measured?.get(component.id);
  if (measuredSize && measuredSize.width > 0 && measuredSize.height > 0) {
    return measuredSize;
  }

  if (isPanelType(component.type)) {
    return { width: PANEL_DEFAULT_W, height: PANEL_DEFAULT_H };
  }
  if (isApiGroupComponent(component)) {
    return computeApiGroupSize(countEndpointChildren(component.id, components));
  }
  if (isDbTableType(component.type)) {
    // db-table's height is derived from its column count; the canvas computes this
    // same value in buildStyle so the rendered height always matches the layout box.
    const columns = (component as unknown as { columns: Array<{ id: string }> }).columns ?? [];
    return { width: DB_TABLE_MAX_W, height: dbTableHeight(columns) };
  }
  if (isCodeElementComponent(component)) {
    // Like db-table: the painted height is the member count, which the canvas computes too.
    return { width: CODE_ELEMENT_W, height: codeElementHeightFor(component.members.length) };
  }
  return { width: DEFAULT_NODE_W, height: DEFAULT_NODE_H };
}

function isCollapsedPanel(component: Component | undefined): boolean {
  return (
    component !== undefined &&
    isPanelType(component.type) &&
    "collapsed" in component &&
    component.collapsed === true
  );
}

/**
 * Whether a collapsed panel sits anywhere above `component`. The canvas hides
 * such a component (`buildCollapsedPanelIds`), so the layout leaves it out too:
 * handing ELK a collapsed panel's hidden children sizes the panel as if it were
 * open, and its neighbours keep their distance from a box the canvas does not
 * draw. Left out, a hidden child keeps its stored, parent-relative position and
 * is where it was when the panel is expanded again.
 */
function insideCollapsedPanel(
  component: Component,
  components: Record<string, Component>,
): boolean {
  let parentId = component.parentId;
  const seen = new Set<string>();
  while (parentId !== null && parentId !== undefined && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = components[parentId];
    if (parent === undefined) return false;
    if (isCollapsedPanel(parent)) return true;
    parentId = parent.parentId;
  }
  return false;
}

/** `rootIds` plus every component nested under them, at any depth. */
function collectSubtree(
  components: Record<string, Component>,
  rootIds: readonly string[],
): Set<string> {
  const childIdsByParent = new Map<string, string[]>();
  for (const component of Object.values(components)) {
    const parentId = component.parentId;
    if (parentId === null || parentId === undefined) continue;
    const siblings = childIdsByParent.get(parentId);
    if (siblings) siblings.push(component.id);
    else childIdsByParent.set(parentId, [component.id]);
  }

  const included = new Set<string>();
  const visit = (id: string): void => {
    if (included.has(id) || components[id] === undefined) return;
    included.add(id);
    for (const childId of childIdsByParent.get(id) ?? []) {
      // ApiGroup's children (endpoints) are laid out by ApiGroup itself, not by
      // the diagram layout engine. Excluding them here means they stay put.
      const child = components[childId];
      if (child && isApiGroupComponent(components[id]!)) continue;
      if (child && isTextType(child.type)) continue;
      if (isCollapsedPanel(components[id])) continue;
      visit(childId);
    }
  };
  for (const id of rootIds) visit(id);

  return included;
}

/**
 * Builds a layout graph from the diagram's own types.
 *
 * Every component in scope goes in — including notes, and including components
 * with no connections at all. Filtering those out is what made the old engine
 * silently drop nodes and do nothing on a diagram with no edges.
 */
export function fromDiagram(
  components: Record<string, Component>,
  connections: readonly Connection[],
  nodeLayouts: Record<string, NodeLayout>,
  options: FromDiagramOptions = {},
): LayoutGraph {
  // Children of ApiGroups (endpoints) are excluded from the layout graph in both paths.
  // The ApiGroup itself is included — ELK needs its box to size and position it.
  // The scoped case (with rootIds) uses collectSubtree which already skips them.
  const apiGroupIds = new Set(
    Object.values(components)
      .filter((c) => isApiGroupComponent(c))
      .map((c) => c.id),
  );

  const included =
    options.rootIds === undefined
      ? new Set(
          Object.keys(components).filter((id) => {
            const comp = components[id];
            if (!comp) return false;
            // Free text is a decoration: it stays where the author put it.
            if (isTextType(comp.type)) return false;
            // ApiGroups themselves are included (ELK sizes them from their children).
            // Their endpoint children are excluded (ApiGroup manages those itself).
            if (isApiGroupComponent(comp)) return true;
            if (comp.parentId && apiGroupIds.has(comp.parentId)) return false;
            if (insideCollapsedPanel(comp, components)) return false;
            return true;
          }),
        )
      : collectSubtree(components, options.rootIds);

  const nodes: LayoutNode[] = [];
  for (const id of included) {
    const component = components[id];
    if (component === undefined) continue;
    const { width, height } =
      options.natural?.get(id) ?? sizeOf(component, nodeLayouts, options.measured, components);
    const node: LayoutNode = {
      id,
      parentId: component.parentId ?? null,
      width,
      height,
      sortKey: `${component.type}\u0000${component.name}`,
    };
    if (isPanelType(component.type)) node.topInset = panelTopInset(component.description);
    const singlePort = options.handleSpecFor && singlePortOf(options.handleSpecFor(component));
    if (singlePort) node.singlePort = singlePort;
    nodes.push(node);
  }

  // Remap ends that sit on grouped endpoints onto the api-group, then drop
  // self-loops and duplicate peer pairs so ELK sees one relationship per pair.
  const seenPairs = new Set<string>();
  const edges: LayoutGraph["edges"] = [];
  for (const connection of connections) {
    const sourceId = layoutEndpointId(connection.sourceId, components, apiGroupIds);
    const targetId = layoutEndpointId(connection.targetId, components, apiGroupIds);
    if (!included.has(sourceId) || !included.has(targetId)) continue;
    if (sourceId === targetId) continue;
    const pairKey = `${sourceId}->${targetId}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);
    // The label goes to ELK so it gets a place of its own between the two
    // nodes; every caller of this graph keeps ELK's routes, which go around it.
    const labelBox = edgeLabelBox(connection.label, connection.technology);
    edges.push({ id: connection.id, sourceId, targetId, ...(labelBox && { labelBox }) });
  }

  return { nodes, edges };
}

/**
 * Ids whose size the caller should write back after a layout.
 *
 * Only panels: their box has to hold their children, and the canvas reads a
 * panel's size from the stored layout (`panel.descriptor.ts`). Every other node
 * type sizes itself from its own content, so writing a layout size would pin it
 * to something the DOM never agreed to.
 *
 * A collapsed panel is left out: the layout sees it as a leaf at its collapsed
 * size, and writing that back would be a no-op at best — the size it opens to is
 * kept on the component (`collapsedWidth`/`collapsedHeight`), not in the layout.
 */
export function resizableIds(
  graph: LayoutGraph,
  components: Record<string, Component>,
): Set<string> {
  const ids = new Set<string>();
  for (const node of graph.nodes) {
    const component = components[node.id];
    if (component === undefined || !isPanelType(component.type)) continue;
    if (isCollapsedPanel(component)) continue;
    ids.add(node.id);
  }
  return ids;
}

/**
 * The containers an auto-layout wraps to their content afterwards: the resizable
 * ones, which already leave a collapsed panel out — `fitGroupToChildren` leaves
 * it alone too.
 */
export function fitToContentIds(
  graph: LayoutGraph,
  components: Record<string, Component>,
): Set<string> {
  return resizableIds(graph, components);
}
