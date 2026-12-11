import type { CSSProperties } from "react";
import type { Edge, Node } from "@xyflow/react";
import { isApiGroupComponent } from "@/features/diagram/model/component.guards";
import { isEndpointType } from "@/features/diagram/model/component-type-constants";
import { buildEdge, type EdgeBuildParams } from "../edges/data/buildEdges";
import type { NodeBuildContext, NodeTypeDescriptor } from "../nodes/node-types/types";
import type { DiagramSurfacePolicy } from "./canvasInteractionPolicy";
import type { ViewNode, ViewSnapshot } from "./resolveViewSnapshot";
import { compactTabBox } from "./compactView";
import { withPodLinkStyle } from "@/features/diagram/utils/k8s-pod";

/** The reading canvas selects no edge. */
const EMPTY_EDGE_SELECTION: ReadonlySet<string> = new Set();

/*
 * The whole projection, Diagram view → React Flow arrays, as one pure step.
 *
 * `resolveViewSnapshot` decides what is shown (scene, placement, nesting,
 * z-index, hiding, order); this turns that into nodes and edges with the
 * element descriptors' `buildData` / `buildStyle` and `buildEdge`. What only
 * the editor has — selection, compare mode, tag filter, pending LLM previews,
 * coverage dimming, locks — is not here: it is applied on top, as overlays, by
 * `useCanvasNodes` / `useCanvasEdges`, and an overlay may only add style,
 * classes and interaction restrictions. Position, size, z-index, order and
 * edge geometry are decided here and nowhere else, which is what makes "same
 * diagram → same picture" a property of the code rather than a rule to keep.
 *
 * Pure: model, utils and leaf modules only — no store, LLM, collaboration or
 * React Flow at runtime (`resolveViewSnapshot.test.ts` walks the imports). The
 * element registry is handed in (`describe`), and so are the handle
 * assignments, which come from the registry's handle specs.
 *
 * The identity caches stay with the hooks: this returns fresh objects every
 * call, and the callers decide which of them React Flow gets to keep.
 */

/** The element registry's lookup — `resolveNodeDescriptor` in the app. */
export type DescribeNodeFully = (component: ViewNode["component"]) => NodeTypeDescriptor;

export interface EdgeHandleAssignment {
  connId: string;
  sourceHandle: string;
  targetHandle: string;
}

/** What `buildEdge` reads of a canvas: the diagram and the reading being played, if any. */
export type EdgeProjectionContext = Pick<
  EdgeBuildParams,
  | "diagram"
  | "isPlaying"
  | "isRecording"
  | "activeStep"
  | "flowHighlight"
  | "flowBadges"
  | "coverage"
>;

export interface ProjectionDeps {
  describe: DescribeNodeFully;
  handleAssignments: readonly EdgeHandleAssignment[];
}

/**
 * What a reader's node data cannot do: every control that would edit the
 * diagram is off (`controlsDisabled`), and the callbacks that open, edit or
 * reorder are gone. Part of the read policy, like the interaction flags —
 * a constant of the `read` branch, not a step the viewer runs afterwards.
 * Playing a flow (`onPlayFlow`, the `.flow-play-control` buttons) stays.
 */
const READ_ONLY_DATA = {
  controlsDisabled: true,
  onDrillDown: undefined,
  onEmbed: undefined,
  onReorderHandle: undefined,
  onAddEndpoint: undefined,
  onOpenInCanvas: undefined,
  onInlineEditingChange: undefined,
} as const;

/**
 * An endpoint inside an API group is laid out by its group; the author moves
 * the group, not the endpoint. A structural rule of the editor's base, not a
 * mode — which is why it is here and not an overlay.
 */
function isLockedInGroup(viewNode: ViewNode, components: ViewSnapshot["components"]): boolean {
  const { component } = viewNode;
  if (!isEndpointType(component.type) || component.parentId == null) return false;
  const parent = components[component.parentId];
  return parent !== undefined && isApiGroupComponent(parent);
}

function projectNode(
  viewNode: ViewNode,
  view: ViewSnapshot,
  ctx: NodeBuildContext,
  policy: DiagramSurfacePolicy,
  describe: DescribeNodeFully,
): Node {
  const { component, layout } = viewNode;
  const descriptor = describe(component);
  // A tab on a compact parent is drawn at a box derived from the parent's
  // width, sticking out of its right edge; its stored layout is left alone.
  const tab =
    viewNode.tabIndex !== undefined && component.parentId
      ? compactTabBox(viewNode.tabIndex, view.nodeLayouts[component.parentId]?.width ?? 0)
      : undefined;
  const common = {
    id: component.id,
    type: descriptor.rfType,
    position: tab ? { x: tab.x, y: tab.y } : { x: layout?.x ?? 0, y: layout?.y ?? 0 },
    zIndex: viewNode.zIndex,
    // A child stays inside its panel while dragged (`extent: "parent"`): leaving a group is
    // an explicit ungroup (Cmd/Ctrl+Shift+G or the toolbar), never a drag. A tab sticks out
    // of its compact parent by design, so it is not clamped.
    ...(viewNode.isChild
      ? { parentId: component.parentId!, ...(tab ? {} : { extent: "parent" as const }) }
      : {}),
    hidden: viewNode.isHidden,
    data: descriptor.buildData(component, ctx) as Record<string, unknown>,
  };
  const tabSize = tab ? { width: tab.width, height: tab.height } : {};

  if (policy.kind === "read") {
    return {
      ...common,
      data: { ...common.data, ...READ_ONLY_DATA },
      draggable: false,
      selectable: false,
      connectable: false,
      style: tab
        ? { ...descriptor.buildStyle?.(component, ctx), ...tabSize }
        : descriptor.buildStyle?.(component, ctx),
    };
  }

  const lockedInGroup = isLockedInGroup(viewNode, view.components);
  return {
    ...common,
    connectable: descriptor.connectable,
    selected: false,
    // A tab's place is derived from its parent: dragging it would write a position nobody sees.
    draggable: tab ? false : (descriptor.draggable ?? !lockedInGroup),
    selectable: descriptor.selectable ?? !lockedInGroup,
    focusable: descriptor.focusable ?? !lockedInGroup,
    className: undefined,
    ...(descriptor.dragHandle ? { dragHandle: descriptor.dragHandle } : {}),
    // Always an object on the editor path: overlays write opacity into it.
    style: { ...descriptor.buildStyle?.(component, ctx), ...tabSize } as CSSProperties,
  };
}

/** Every shown node, in the view's render order. */
export function projectNodes(
  view: ViewSnapshot,
  ctx: NodeBuildContext,
  policy: DiagramSurfacePolicy,
  describe: DescribeNodeFully,
): Node[] {
  return view.nodes.map((viewNode) => projectNode(viewNode, view, ctx, policy, describe));
}

/**
 * Every shown edge, in connection order, each stamped with its resting
 * waypoints and label offset from `diagram.edgeLayouts` — on both surfaces, so
 * `EditableEdge` never reads geometry from the store (slice 6). The viewer's
 * edges are also not selectable.
 */
export function projectEdges(
  view: ViewSnapshot,
  ctx: EdgeProjectionContext,
  policy: DiagramSurfacePolicy,
  handleAssignments: readonly EdgeHandleAssignment[],
): Edge[] {
  const assignmentById = new Map(handleAssignments.map((entry) => [entry.connId, entry]));
  const reading = policy.kind === "read";
  return view.shownConnections.map((connection) => {
    const drawn = withPodLinkStyle(connection, view.components);
    const edge = buildEdge(drawn, assignmentById.get(connection.id), {
      diagram: ctx.diagram,
      selectedEdgeIds: EMPTY_EDGE_SELECTION,
      isPlaying: ctx.isPlaying,
      isRecording: ctx.isRecording,
      isCompareMode: false,
      activeStep: ctx.activeStep,
      flowHighlight: ctx.flowHighlight,
      flowBadges: ctx.flowBadges,
      coverage: ctx.coverage,
      tagFilterEdgeDimmed: false,
      // Links shared before `edgeLayouts` existed arrive without it; an empty
      // map still stamps every edge.
      edgeLayouts: ctx.diagram.edgeLayouts ?? {},
    });
    return reading ? { ...edge, selectable: false } : edge;
  });
}

/**
 * The full projection: `projectNodes` + `projectEdges` over one view.
 *
 * The viewer calls this. The editor calls the two halves from the two hooks
 * that own them (`useCanvasNodes`, `useCanvasEdges`), which memoise on
 * different inputs — calling the whole from both would build every edge on a
 * selection change and every node on an edge selection.
 *
 * @example
 * const view = resolveViewSnapshot(diagram, { versionId: null }, resolveNodeDescriptor);
 * const { nodes, edges } = projectDiagram(view, ctx, readPolicy(), {
 *   describe: resolveNodeDescriptor,
 *   handleAssignments,
 * });
 */
export function projectDiagram(
  view: ViewSnapshot,
  ctx: NodeBuildContext,
  policy: DiagramSurfacePolicy,
  deps: ProjectionDeps,
): { nodes: Node[]; edges: Edge[] } {
  // No legend node here: the viewer shows its legend as an overlay (`ViewerLegendOverlay`).
  return {
    nodes: projectNodes(view, ctx, policy, deps.describe),
    edges: projectEdges(view, ctx, policy, deps.handleAssignments),
  };
}
