import type {
  Component,
  Connection,
  Diagram,
  DiagramModel,
  LegendOverride,
  NodeLayout,
} from "@/features/diagram/model";
import { isApiGroupComponent, isPanelComponent } from "@/features/diagram/model/component.guards";
import { placedComponents, placedConnections } from "@/features/diagram/utils/placement";
import { resolveCanvasSnapshot } from "@/features/diagram/utils/version.utils";
import {
  getCachedCanvasSnapshot,
  type ResolvedSnapshot,
} from "@/features/diagram/utils/snapshot-cache";
import type { NodeTypeDescriptor } from "../nodes/node-types/types";
import { hideSharedEdges, type SharedReveal } from "@/features/diagram/utils/shared";
import { remapConnectionsToVisible } from "./compactView";
import { stackingZIndex } from "./stacking";

/*
 * Pure by construction: this module imports the diagram model and utils only —
 * no store, LLM, collaboration or React Flow. The one thing it needs from the
 * element registry, a node's descriptor, is handed in (`describe`), because
 * the registry is what reaches the store. `resolveViewSnapshot.test.ts` walks
 * the imports to keep it that way.
 */

/** What the view needs to know of a node's type: whether it nests, and its default z. */
export type ViewNodeDescriptor = Pick<
  NodeTypeDescriptor,
  "canHaveParent" | "zIndex" | "acceptsChildren" | "collapsible" | "tabOnCompactParent"
>;
export type DescribeNode = (component: Component) => ViewNodeDescriptor;

/**
 * Which diagram is being looked at, and the only thing the two surfaces may
 * legitimately disagree on.
 *
 * The editor passes the scene the author has open (and the second one while
 * comparing two); a reader passes the scene the diagram has open, so a link
 * draws what its author saw. Only the comparison is the editor's alone.
 */
export interface ViewSnapshotOptions {
  versionId: string | null;
  compareVersionId?: string | null;
  /**
   * Edges a shared element hides that are being shown anyway: its "show the
   * N edges", or the one a flow step is on (F5). A view state, never saved.
   */
  reveal?: SharedReveal;
  /**
   * Whether texts are drawn. Absent means the diagram's saved `textsVisible`
   * (a viewer); the editor passes its own, local state of the text layer.
   */
  textsVisible?: boolean;
}

/** One placed component, as the canvas shows it. */
export interface ViewNode {
  component: Component;
  layout: NodeLayout | undefined;
  /** `layout.zIndex` (bring to front / send to back) over the default, in its layer. */
  zIndex: number;
  /** Hidden itself, or under a collapsed or hidden panel. */
  isHidden: boolean;
  /** Nested inside its parent (the parent is a placed panel or API group). */
  isChild: boolean;
  /** Drawn as the n-th tab on its compact parent (`tabOnCompactParent`), from 0. */
  tabIndex?: number;
}

export interface ViewSnapshot {
  /** The scene-resolved components, placed or not — ancestry is read through these. */
  components: Record<string, Component>;
  connections: Record<string, Connection>;
  nodeLayouts: Record<string, NodeLayout>;
  /** Placed panels and API groups: the only things a node can be nested in. */
  panelIds: Set<string>;
  /** Collapsed panels and compact typed containers: what hides a node's children. */
  collapsedPanelIds: Set<string>;
  /** The compact typed containers alone: what edges and flow steps are redrawn onto. */
  compactContainerIds: Set<string>;
  /** Children drawn as tabs on a compact parent, with their place among its tabs. */
  compactTabIds: Map<string, number>;
  /** Every placed component, in render order. Hidden ones stay, flagged. */
  nodes: ViewNode[];
  /**
   * Connections with both ends placed — what handle counts and assignments are
   * built from — with ends hidden in a compact container drawn on it.
   */
  placedConnections: Connection[];
  /** The edges drawn: placed connections whose ends are not hidden. */
  shownConnections: Connection[];
  /** Whether the diagram asks for its generated legend node (`showLegend === true`). */
  showLegend: boolean;
  /** The author's renames and hides of legend entries, by edge signature. */
  legendOverrides?: Readonly<Record<string, LegendOverride>>;
}

/** What a canvas with no diagram shows. One shared object, so memos stay put. */
export const EMPTY_VIEW_SNAPSHOT: ViewSnapshot = Object.freeze({
  components: {},
  connections: {},
  nodeLayouts: {},
  panelIds: new Set<string>(),
  collapsedPanelIds: new Set<string>(),
  compactContainerIds: new Set<string>(),
  compactTabIds: new Map<string, number>(),
  nodes: [],
  placedConnections: [],
  shownConnections: [],
  showLegend: false,
});

/**
 * The scene the view shows.
 *
 * When the options name the scenes the diagram itself has open — always the
 * editor's case — this goes through `getCachedCanvasSnapshot`, so the editor
 * keeps the object identity its memos depend on. Any other request (a link
 * asking for the base while the author had a scene open) resolves fresh.
 */
export function resolveViewScene(
  diagram: Diagram | DiagramModel,
  options: ViewSnapshotOptions,
): ResolvedSnapshot {
  const versionId = options.versionId;
  const compareVersionId = options.compareVersionId ?? null;
  if (
    (diagram.activeVersionId ?? null) === versionId &&
    (diagram.compareVersionId ?? null) === compareVersionId
  ) {
    return getCachedCanvasSnapshot(diagram);
  }
  return resolveCanvasSnapshot({ ...diagram, activeVersionId: versionId, compareVersionId });
}

/** Whether the descriptor makes its component a typed container. */
function isTypedContainer(component: Component, describe?: DescribeNode): boolean {
  return describe?.(component).acceptsChildren !== undefined;
}

/**
 * Containers a node can be nested in: panels, API groups, and — given the
 * registry's `describe` — every typed container.
 */
export function buildPanelIds(
  components: readonly Component[],
  describe?: DescribeNode,
): Set<string> {
  const ids = new Set<string>();
  for (const c of components) {
    if (isPanelComponent(c) || isApiGroupComponent(c) || isTypedContainer(c, describe)) {
      ids.add(c.id);
    }
  }
  return ids;
}

/** Typed containers drawn compact: `collapsible` and flagged `collapsed`. */
function buildCompactContainerIds(
  components: Record<string, Component>,
  describe?: DescribeNode,
): Set<string> {
  const ids = new Set<string>();
  if (!describe) return ids;
  for (const c of Object.values(components)) {
    if ((c as { collapsed?: boolean }).collapsed === true && describe(c).collapsible === true) {
      ids.add(c.id);
    }
  }
  return ids;
}

/**
 * Children that stay on screen as tabs on a compact parent, each with its
 * place: top to bottom as they sit in the parent, then by name.
 */
function buildCompactTabIds(
  components: Record<string, Component>,
  compactIds: ReadonlySet<string>,
  nodeLayouts: Record<string, NodeLayout>,
  describe?: DescribeNode,
): Map<string, number> {
  const tabs = new Map<string, number>();
  if (!describe || compactIds.size === 0) return tabs;
  const byParent = new Map<string, Component[]>();
  for (const c of Object.values(components)) {
    if (!c.parentId || !compactIds.has(c.parentId)) continue;
    if (describe(c).tabOnCompactParent?.(c) !== true) continue;
    const siblings = byParent.get(c.parentId) ?? [];
    siblings.push(c);
    byParent.set(c.parentId, siblings);
  }
  for (const siblings of byParent.values()) {
    siblings
      .sort(
        (a, b) =>
          (nodeLayouts[a.id]?.y ?? 0) - (nodeLayouts[b.id]?.y ?? 0) || a.name.localeCompare(b.name),
      )
      .forEach((c, index) => tabs.set(c.id, index));
  }
  return tabs;
}

/** The edges drawn: a connection to a hidden component is not. */
function filterVisibleConnections(
  connections: Connection[],
  components: Record<string, { hidden?: boolean }>,
): Connection[] {
  return connections.filter((conn) => {
    const src = components[conn.sourceId];
    const tgt = components[conn.targetId];
    return !src?.hidden && !tgt?.hidden;
  });
}

export function buildCollapsedPanelIds(components: Record<string, Component>): Set<string> {
  return new Set(
    Object.values(components)
      .filter((c) => isPanelComponent(c) && c.collapsed)
      .map((c) => c.id),
  );
}

function hasCollapsedOrHiddenAncestor(
  comp: Component,
  components: Record<string, Component>,
  collapsedPanelIds: Set<string>,
  isTab = false,
): boolean {
  let currentParentId = comp.parentId;
  // A tab is not hidden by its compact parent — only by whatever hides the parent.
  if (isTab && currentParentId) {
    const parent = components[currentParentId];
    if (!parent) return false;
    if (parent.hidden === true) return true;
    currentParentId = parent.parentId;
  }
  while (currentParentId !== null && currentParentId !== undefined) {
    const parent = components[currentParentId];
    if (!parent) break;
    if (collapsedPanelIds.has(currentParentId)) return true;
    if (parent.hidden === true) return true;
    currentParentId = parent.parentId;
  }
  return false;
}

/**
 * Nesting, stacking and visibility of one node — the part of a node's state
 * that does not depend on who is selecting what. `computeNodeVisibility` (the
 * editor) adds the selection on top of this; the viewer uses it as is.
 */
export function resolveNodeView(
  comp: Component,
  descriptor: ViewNodeDescriptor,
  layout: { zIndex?: number } | undefined,
  panelIds: Set<string>,
  collapsedPanelIds: Set<string>,
  components: Record<string, Component>,
  isTab = false,
): { isChild: boolean; zIndex: number; isHidden: boolean } {
  const isChild = descriptor.canHaveParent && comp.parentId !== null && panelIds.has(comp.parentId);
  const zIndex = stackingZIndex(
    layout?.zIndex ??
      (typeof descriptor.zIndex === "function" ? descriptor.zIndex(comp) : descriptor.zIndex),
  );
  const isHidden =
    comp.hidden === true ||
    hasCollapsedOrHiddenAncestor(comp, components, collapsedPanelIds, isTab);
  return { isChild, zIndex, isHidden };
}

function parentDepth(comp: Component, components: Record<string, Component>): number {
  let depth = 0;
  let currentId = comp.parentId;
  const visited = new Set<string>();
  while (currentId && components[currentId] && !visited.has(currentId)) {
    visited.add(currentId);
    depth++;
    currentId = components[currentId].parentId;
  }
  return depth;
}

/**
 * Render order: containers (panels, API groups) first, then shallower before
 * deeper; ties keep insertion order.
 *
 * React Flow draws nodes in array order and never re-sorts by z-index, so
 * among nodes with equal z the later one is on top. Both surfaces must hand it
 * the same order, or two overlapping panels stack one way in the editor and
 * the other way in a shared link. This is the editor's order, adopted by the
 * viewer. It also puts every
 * parent before its children, which React Flow requires.
 */
export function sortForRender(
  components: readonly Component[],
  componentsById: Record<string, Component>,
  describe?: DescribeNode,
): Component[] {
  const depthCache = new Map<string, number>();
  const depthOf = (comp: Component): number => {
    const cached = depthCache.get(comp.id);
    if (cached !== undefined) return cached;
    const depth = parentDepth(comp, componentsById);
    depthCache.set(comp.id, depth);
    return depth;
  };
  return [...components].sort((a, b) => {
    const aIsGroup = isPanelComponent(a) || isApiGroupComponent(a) || isTypedContainer(a, describe);
    const bIsGroup = isPanelComponent(b) || isApiGroupComponent(b) || isTypedContainer(b, describe);
    if (aIsGroup && !bIsGroup) return -1;
    if (!aIsGroup && bIsGroup) return 1;
    const depthA = depthOf(a);
    const depthB = depthOf(b);
    if (depthA !== depthB) return depthA - depthB;
    return 0;
  });
}

/**
 * What the canvas shows of a diagram: which scene, which components and
 * connections, how each node is nested, stacked and hidden, and in what order
 * — one pure function for the editor and the viewer.
 *
 * Selection (dimming the unselected, rings) is not here: it is the editor's
 * overlay and sits on top of this.
 *
 * The editor reaches the same answer through the steps exported above, at the
 * points where it already computes them — `placedComponents` in its store
 * selectors, `resolveNodeView` inside `computeNodeVisibility`, `sortForRender`
 * inside `useCanvasNodes` — so its memos and identity caches stay as they are.
 * `readWriteParity.test.tsx` holds the two to the same arrays.
 *
 * `describe` is the element registry's lookup (`resolveNodeDescriptor`),
 * passed in rather than imported so this stays free of the store; it is the
 * same for both surfaces, which is why it is not one of the `options`.
 *
 * @example
 * const view = resolveViewSnapshot(diagram, { versionId: null }, resolveNodeDescriptor);
 * view.nodes.map((node) => node.component.id); // render order
 */
export function resolveViewSnapshot(
  diagram: Diagram | DiagramModel,
  options: ViewSnapshotOptions,
  describe: DescribeNode,
): ViewSnapshot {
  const resolved = resolveViewScene(diagram, options);
  const placed = placedComponents(resolved.components, resolved.nodeLayouts, {
    textsVisible: options.textsVisible ?? diagram.textsVisible === true,
  });
  const panelIds = buildPanelIds(placed, describe);
  const compactContainerIds = buildCompactContainerIds(resolved.components, describe);
  const collapsedPanelIds = buildCollapsedPanelIds(resolved.components);
  for (const id of compactContainerIds) collapsedPanelIds.add(id);
  const compactTabIds = buildCompactTabIds(
    resolved.components,
    compactContainerIds,
    resolved.nodeLayouts,
    describe,
  );

  const nodes = sortForRender(placed, resolved.components, describe).map((component): ViewNode => {
    const layout = resolved.nodeLayouts[component.id];
    const tabIndex = compactTabIds.get(component.id);
    const view = resolveNodeView(
      component,
      describe(component),
      layout,
      panelIds,
      collapsedPanelIds,
      resolved.components,
      tabIndex !== undefined,
    );
    return { component, layout, ...view, ...(tabIndex !== undefined ? { tabIndex } : {}) };
  });

  // A badge-mode element's incoming edges are not drawn (the model keeps
  // them); then ends hidden in a compact container are drawn on it.
  const connections = remapConnectionsToVisible(
    hideSharedEdges(
      placedConnections(resolved.connections, resolved.nodeLayouts),
      resolved.components,
      options.reveal,
    ),
    resolved.components,
    compactContainerIds,
    compactTabIds,
  );

  return {
    components: resolved.components,
    connections: resolved.connections,
    nodeLayouts: resolved.nodeLayouts,
    panelIds,
    collapsedPanelIds,
    compactContainerIds,
    compactTabIds,
    nodes,
    placedConnections: connections,
    shownConnections: filterVisibleConnections(connections, resolved.components),
    showLegend: diagram.showLegend === true,
    ...(diagram.legendOverrides && { legendOverrides: diagram.legendOverrides }),
  };
}
