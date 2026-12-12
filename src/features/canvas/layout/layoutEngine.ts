import type { ElkExtendedEdge, ElkNode, ElkPort } from "elkjs";
// The leaf module: the layout path must not pull the diagram store in.
import { HANDLE_PITCH } from "@/features/diagram/model/layout.constants";
import {
  LAYOUT_DENSITY_FACTOR,
  clampLayoutGap,
  type DiagramLayoutSettings,
} from "@/features/diagram/model/layout-settings";
import { readLaidOutGraph } from "./layoutReadability";
import { readElkHandleOrder } from "./elkHandleOrder";
import { alignColumnsRight } from "./columnAlign";
import { runElk } from "./elkRunner";
import { orderLayoutGraph } from "./layoutOrder";
import type {
  LayoutBox,
  LayoutEdge,
  LayoutGraph,
  LayoutNode,
  LayoutPoint,
  LayoutResult,
} from "./contract";

/**
 * The layout options the auto-layout button (Cmd/Ctrl+Shift+L) has always run.
 *
 * The option set is tuned against `layoutReadability`'s counters, not the one
 * that happened to be older. Three notes on it, all verified against elkjs
 * rather than assumed:
 *   - `elk.direction` is "RIGHT". ELK has no "LEFT_TO_RIGHT" token; it ignores
 *     the value and falls back to a default that happens to flow rightwards, so
 *     the mistake is invisible.
 *   - `elk.padding` uses `=` separators. With `:` ELK fails to parse the value
 *     and silently applies its 12px default.
 *   - There is no `elk.resize`. Containers sized to fit their children is ELK's
 *     default for compound nodes, which is what this relies on.
 *
 * Spacing (110 / 220 + edgeNode/edgeEdge) was promoted from the visualization
 * profile after C4 panels with many same-layer siblings still read as a tall
 * stack at 80/150. Between-layer gap is the L→R lever; node/edge gaps keep
 * labels and orthogonal paths from collapsing. Placement stays BRANDES_KOEPF
 * so long edges stay straight for the editor's ELK waypoints.
 *
 * There is one profile. A second, `visualization` (the same set with
 * `nodePlacement.strategy=NETWORK_SIMPLEX`), re-arranged diagrams for `/viewer`
 * and measured 13 crossings against this set's 15 over the four
 * `reference-diagrams`. It went with the viewer's re-layout: every surface now
 * draws the layout the author saved, so the only layout that runs is the one
 * the author runs. If the editor's auto-layout ever wants that placement, that
 * measurement is the starting point.
 *
 * `edgeEdgeBetweenLayers` is the gap between the vertical channels edges take
 * between two layers, and is not `spacing.edgeEdge` (that one is within a
 * layer). ELK's default is 10, which drew neighbouring channels close enough
 * to read as one line. Measured 2026-10-21 over the reference, generated and
 * PixLedger diagrams: vertical segments of different edges within 10px of each
 * other 125 → 2, for +1% area, with crossings and label overlaps unchanged. Mermaid gets the same effect from
 * `spacing.baseValue`.
 *
 * The port options bundle each side's edges around its middle, `HANDLE_PITCH`
 * apart — where the canvas draws its handles (see `withPorts`). `FIXED_SIDE`
 * keeps outputs on the right and inputs on the left but leaves ELK free to
 * order them; `spacing.portPort` is only read from the root, not per node.
 *
 * Options that are *not* here were removed on measurement, not on taste:
 * `layering.strategy=LONGEST_PATH` measured worse (11 crossings against 9), and
 * `layered.wrapping.strategy` breaks a linear chain into rows, which contradicts
 * the reading-direction rule in AGENTS.md. Both are covered by tests.
 *
 * The author can scale the spacings per diagram (`elkSpacingFor`): a density
 * multiplies every value tuned above, labelled ones included, so their measured
 * ratios hold. Padding and `spacing.portPort` are not scaled — they encode where
 * the canvas draws its headers and handles, not how airy the diagram is.
 */
export const ELK_OPTIONS_INTERACTIVE: Record<string, string> = {
  "elk.algorithm": "layered",
  "elk.direction": "RIGHT",
  "elk.edgeRouting": "ORTHOGONAL",
  "elk.layered.spacing.nodeNodeBetweenLayers": "220",
  "elk.spacing.nodeNode": "110",
  "elk.spacing.edgeNode": "40",
  "elk.spacing.edgeEdge": "25",
  "elk.layered.spacing.edgeEdgeBetweenLayers": "20",
  "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
  "elk.padding": "[top=40,left=40,bottom=40,right=40]",
  "elk.hierarchyHandling": "INCLUDE_CHILDREN",
  "elk.portConstraints": "FIXED_SIDE",
  "elk.portAlignment.default": "CENTER",
  "elk.spacing.portPort": String(HANDLE_PITCH),
};

/**
 * Applied on top of `ELK_OPTIONS_INTERACTIVE` when any edge carries a
 * `labelBox` (the Mermaid 12 approach: labels are inline, so ELK routes around
 * them).
 *
 *   - An inline label is a layer of its own, so a labelled edge spans two
 *     between-layer gaps. Halving the gap gives most of that width back:
 *     measured over the reference diagrams, area went +61% at 220 and +24% at
 *     110, with the same crossing count.
 *   - BALANCED alignment was the one option of Mermaid's preset that helped;
 *     its DEPTH_FIRST cycle breaking made every diagram worse and is left out.
 *
 * Numbers from `elkMermaidParity.experiment.test.ts`.
 */
const ELK_OPTIONS_LABELLED: Record<string, string> = {
  "elk.layered.spacing.nodeNodeBetweenLayers": "110",
  "elk.layered.nodePlacement.bk.fixedAlignment": "BALANCED",
};

/** The spacings a density scales. Everything else in the option set is left as tuned. */
const DENSITY_SCALED_KEYS = [
  "elk.layered.spacing.nodeNodeBetweenLayers",
  "elk.spacing.nodeNode",
  "elk.spacing.edgeNode",
  "elk.spacing.edgeEdge",
  "elk.layered.spacing.edgeEdgeBetweenLayers",
] as const;

/**
 * The option overrides a diagram's layout settings make, on top of the tuned
 * set (`ELK_OPTIONS_INTERACTIVE`, plus `ELK_OPTIONS_LABELLED` when `labelled`).
 *
 * Empty for the default settings, so a diagram nobody tuned runs exactly the
 * options the baselines lock. The density scales every spacing first; an
 * advanced gap then replaces its own spacing, clamped, whatever the density.
 */
export function elkSpacingFor(
  settings: DiagramLayoutSettings | undefined,
  labelled: boolean,
): Record<string, string> {
  const overrides: Record<string, string> = {};
  if (!settings) return overrides;

  const factor = LAYOUT_DENSITY_FACTOR[settings.density ?? "normal"] ?? 1;
  if (factor !== 1) {
    const tuned = { ...ELK_OPTIONS_INTERACTIVE, ...(labelled ? ELK_OPTIONS_LABELLED : {}) };
    for (const key of DENSITY_SCALED_KEYS) {
      const value = Number(tuned[key]);
      if (Number.isFinite(value)) overrides[key] = String(Math.round(value * factor));
    }
  }
  if (typeof settings.layerGap === "number" && Number.isFinite(settings.layerGap)) {
    overrides["elk.layered.spacing.nodeNodeBetweenLayers"] = String(
      clampLayoutGap(settings.layerGap),
    );
  }
  if (typeof settings.nodeGap === "number" && Number.isFinite(settings.nodeGap)) {
    overrides["elk.spacing.nodeNode"] = String(clampLayoutGap(settings.nodeGap));
  }
  return overrides;
}

/**
 * The two gaps the Arrange menu shows, as the layout will use them: the
 * override when there is one, the density-scaled tuned value otherwise.
 */
export function effectiveLayoutGaps(
  settings: DiagramLayoutSettings | undefined,
  labelled: boolean,
): { layerGap: number; nodeGap: number } {
  const options = {
    ...ELK_OPTIONS_INTERACTIVE,
    ...(labelled ? ELK_OPTIONS_LABELLED : {}),
    ...elkSpacingFor(settings, labelled),
  };
  return {
    layerGap: Number(options["elk.layered.spacing.nodeNodeBetweenLayers"]),
    nodeGap: Number(options["elk.spacing.nodeNode"]),
  };
}

/** Whether ELK reserves room for labels in this graph, which picks `ELK_OPTIONS_LABELLED`. */
function hasLabels(graph: LayoutGraph): boolean {
  return graph.edges.some((edge) => edge.labelBox?.text);
}

/**
 * `layout`, arranged the way a diagram's settings ask. What every production
 * caller runs, so the toolbar, the shortcut, the assistant and generation cannot
 * space a diagram differently. Absent settings run the tuned options unchanged.
 */
export function layoutWithSettings(
  settings: DiagramLayoutSettings | undefined,
): (graph: LayoutGraph) => Promise<LayoutResult> {
  return async (graph) => {
    const result = await layout(graph, elkSpacingFor(settings, hasLabels(graph)));
    return settings?.columnAlign === "right" ? alignColumnsRight(graph, result) : result;
  };
}

/**
 * ELK's interactive strategies: layers, the order within them and the placement are read from
 * each node's `position` instead of chosen afresh. Measured on the canvas's own inserts they
 * did not keep a picture stiller (`autoArrangeStability.experiment`), so the canvas does not
 * use them; `api.layout.arrange` (plugin API 1.19) uses them when a plugin hands over positions,
 * to keep its layout close to what it drew.
 */
const ELK_OPTIONS_KEEP_ORDER: Record<string, string> = {
  "elk.layered.layering.strategy": "INTERACTIVE",
  "elk.layered.crossingMinimization.strategy": "INTERACTIVE",
  "elk.layered.nodePlacement.strategy": "INTERACTIVE",
};

/**
 * `layout` that keeps the order of what is drawn: when any node carries a `position`, the
 * interactive strategies above read it; otherwise it is `layout`. What the plugin API's
 * `layout.arrange` runs (`features/plugins/plugin-layout.ts`).
 */
export function layoutKeepingOrder(graph: LayoutGraph): Promise<LayoutResult> {
  const seeded = graph.nodes.some((node) => node.position !== undefined);
  return layout(graph, seeded ? ELK_OPTIONS_KEEP_ORDER : {});
}

const ELK_ROOT_ID = "__structura_layout_root__";

/**
 * Children per parent, with a `parentId` pointing outside the graph collapsed to
 * a root. That is what lets a caller hand over a panel's children on their own.
 */
function buildChildrenByParent(nodes: readonly LayoutNode[]): Map<string | null, LayoutNode[]> {
  const present = new Set(nodes.map((node) => node.id));
  const childrenByParent = new Map<string | null, LayoutNode[]>();

  for (const node of nodes) {
    const parentId = node.parentId !== null && present.has(node.parentId) ? node.parentId : null;
    const siblings = childrenByParent.get(parentId);
    if (siblings) siblings.push(node);
    else childrenByParent.set(parentId, [node]);
  }

  return childrenByParent;
}

/** Replaces `top` in an ELK `[top=..,left=..]` padding string. */
function withPadding(padding: string | undefined, side: "top" | "left", inset: number): string {
  const sides = (padding ?? "")
    .replace(/[[\]\s]/g, "")
    .split(",")
    .filter((s) => s.length > 0 && !s.startsWith(`${side}=`));
  return `[${side}=${inset},${sides.join(",")}]`;
}

/**
 * A container's padding with room for its header: on top, or on the left in a
 * transposed (top-to-bottom) graph, where the header's side is the left.
 */
function containerPadding(node: LayoutNode, padding: string | undefined): string | undefined {
  if (node.topInset !== undefined) return withPadding(padding, "top", node.topInset);
  if (node.leftInset !== undefined) return withPadding(padding, "left", node.leftInset);
  return undefined;
}

/** Where an edge leaves its source and enters its target, as ELK ports. */
interface EdgePorts {
  byNode: Map<string, ElkPort[]>;
  /** edge id -> its source and target ids, ports where it has them. */
  ends: Map<string, { source: string; target: string }>;
}

function isAncestor(
  ancestorId: string,
  nodeId: string,
  parentOf: ReadonlyMap<string, string | null>,
): boolean {
  const seen = new Set<string>();
  for (let id = parentOf.get(nodeId); id != null && !seen.has(id); id = parentOf.get(id)) {
    if (id === ancestorId) return true;
    seen.add(id);
  }
  return false;
}

/**
 * One port per edge end: the source's on its right side, the target's on its
 * left, as the canvas draws its handles.
 *
 * Without ports ELK spreads a side's edges over the node's whole height —
 * `(i + 1) / (n + 1)` — and the canvas then had to bridge to its own handles.
 * With them, `portAlignment CENTER` and `spacing.portPort` bundle the edges
 * exactly where `handleSlotOffset` puts the handles, so a route starts on its
 * handle. ELK still orders the ports to minimise crossings; `handleOrder`
 * reads that order back off the routes, as before.
 *
 * A side the canvas draws as one point (`LayoutNode.singlePort`) gets one
 * port, which every edge on that side shares.
 *
 * An edge between a container and something inside it gets no ports: its end
 * is on the far side of the border from the side the port would sit on, and
 * ELK routes it better attached to the node itself.
 */
function edgePorts(
  edges: readonly LayoutEdge[],
  nodes: ReadonlyMap<string, LayoutNode>,
  parentOf: ReadonlyMap<string, string | null>,
): EdgePorts {
  const byNode = new Map<string, ElkPort[]>();
  const ends = new Map<string, { source: string; target: string }>();
  const added = new Set<string>();
  /** Adds the port unless a shared one is already there; returns its id. */
  const add = (nodeId: string, id: string, side: "EAST" | "WEST"): string => {
    if (added.has(id)) return id;
    added.add(id);
    const port: ElkPort = { id, width: 0, height: 0, layoutOptions: { "elk.port.side": side } };
    const list = byNode.get(nodeId);
    if (list) list.push(port);
    else byNode.set(nodeId, [port]);
    return id;
  };

  for (const edge of edges) {
    const nested =
      isAncestor(edge.sourceId, edge.targetId, parentOf) ||
      isAncestor(edge.targetId, edge.sourceId, parentOf);
    if (nested) {
      ends.set(edge.id, { source: edge.sourceId, target: edge.targetId });
      continue;
    }
    const sharedOut = nodes.get(edge.sourceId)?.singlePort?.outgoing;
    const sharedIn = nodes.get(edge.targetId)?.singlePort?.incoming;
    const source = add(
      edge.sourceId,
      sharedOut ? `${edge.sourceId}__shared_out` : `${edge.id}__out`,
      "EAST",
    );
    const target = add(
      edge.targetId,
      sharedIn ? `${edge.targetId}__shared_in` : `${edge.id}__in`,
      "WEST",
    );
    ends.set(edge.id, { source, target });
  }
  return { byNode, ends };
}

/** ELK's per-node layer constraint: what `LayoutNode.firstLayer` sets. */
const FIRST_LAYER_KEY = "elk.layered.layering.layerConstraint";

function buildElkNode(
  node: LayoutNode,
  childrenByParent: Map<string | null, LayoutNode[]>,
  options: Record<string, string>,
  portsByNode: ReadonlyMap<string, ElkPort[]>,
  visited: Set<string>,
): ElkNode {
  const ports = portsByNode.get(node.id);
  const first = node.firstLayer ? { [FIRST_LAYER_KEY]: "FIRST" } : undefined;
  const shape: ElkNode = {
    id: node.id,
    width: node.width,
    height: node.height,
    ...(node.position && { x: node.position.x, y: node.position.y }),
    // A leaf has no options of its own, and ELK does not hand a parent's port
    // options down to it: without these its ports would float to any side.
    ...(ports && {
      ports,
      layoutOptions: {
        "elk.portConstraints": options["elk.portConstraints"]!,
        "elk.portAlignment.default": options["elk.portAlignment.default"]!,
        ...first,
      },
    }),
    ...(!ports && first && { layoutOptions: first }),
  };
  // A containment cycle would recurse forever and hang the tab. The IR validator
  // rejects cycles and the store should not create them, so this is insurance
  // rather than an expected path.
  if (visited.has(node.id)) return shape;
  visited.add(node.id);

  const children = childrenByParent.get(node.id) ?? [];
  if (children.length === 0) return shape;

  return {
    ...shape,
    layoutOptions: (() => {
      const padding = containerPadding(node, options["elk.padding"]);
      return {
        ...options,
        ...(padding !== undefined && { "elk.padding": padding }),
        ...first,
      };
    })(),
    children: children.map((child) =>
      buildElkNode(child, childrenByParent, options, portsByNode, visited),
    ),
  };
}

function collectBoxes(node: ElkNode, boxes: Map<string, LayoutBox>): void {
  if (node.id !== ELK_ROOT_ID) {
    boxes.set(node.id, {
      x: node.x ?? 0,
      y: node.y ?? 0,
      width: node.width ?? 0,
      height: node.height ?? 0,
    });
  }
  for (const child of node.children ?? []) {
    collectBoxes(child, boxes);
  }
}

function emptyResult(): LayoutResult {
  return {
    boxes: new Map(),
    edgeRoutes: new Map(),
    handleOrder: { outgoing: new Map(), incoming: new Map() },
    bounds: { width: 0, height: 0 },
  };
}

/**
 * Runs ELK and returns its graph untouched.
 *
 * Exposed so the readability counter can measure the same output the canvas is
 * built from, and so layout options can be compared without going through a
 * consumer. `optionOverrides` exists for that comparison only — production
 * callers use `layout`, which applies the configuration above.
 */
export async function layoutElkGraph(
  graph: LayoutGraph,
  optionOverrides: Record<string, string> = {},
): Promise<ElkNode> {
  const labelled = hasLabels(graph);
  const options = {
    ...ELK_OPTIONS_INTERACTIVE,
    ...(labelled ? ELK_OPTIONS_LABELLED : {}),
    ...optionOverrides,
  };

  const ordered = orderLayoutGraph(graph);
  const nodes = ordered.nodes;
  const present = new Set(nodes.map((node) => node.id));
  const childrenByParent = buildChildrenByParent(nodes);
  const roots = childrenByParent.get(null) ?? [];

  // An edge with an endpoint outside the graph has nothing to attach to; ELK
  // throws on an unresolvable endpoint rather than ignoring it.
  const edges: LayoutEdge[] = ordered.edges.filter(
    (edge) => present.has(edge.sourceId) && present.has(edge.targetId),
  );

  const parentOf = new Map<string, string | null>();
  for (const [parentId, children] of childrenByParent) {
    for (const child of children) parentOf.set(child.id, parentId);
  }
  const ports = edgePorts(edges, new Map(nodes.map((node) => [node.id, node])), parentOf);

  const elkEdges: ElkExtendedEdge[] = edges.map((edge) => ({
    id: edge.id,
    sources: [ports.ends.get(edge.id)!.source],
    targets: [ports.ends.get(edge.id)!.target],
    // elkjs ignores a label with no text, so an empty one reserves nothing.
    ...(edge.labelBox?.text && {
      labels: [
        {
          id: `${edge.id}__label`,
          text: edge.labelBox.text,
          width: edge.labelBox.width,
          height: edge.labelBox.height,
          layoutOptions: { "elk.edgeLabels.inline": "true", "elk.edgeLabels.placement": "CENTER" },
        },
      ],
    }),
  }));

  const visited = new Set<string>();
  const elkGraph: ElkNode = {
    id: ELK_ROOT_ID,
    layoutOptions: options,
    children: roots.map((root) =>
      buildElkNode(root, childrenByParent, options, ports.byNode, visited),
    ),
    edges: elkEdges,
  };

  return runElk(elkGraph);
}

/**
 * Lays out a graph. Pure and deterministic: no React, no store, no DOM, no
 * measurement of a rendered element. Everything that varies is in the graph.
 *
 * `optionOverrides` has the same purpose as on `layoutElkGraph`: comparing
 * configurations end to end. Production callers omit it, or go through
 * `layoutWithSettings` / `layoutKeepingOrder`.
 */
export async function layout(
  graph: LayoutGraph,
  optionOverrides: Record<string, string> = {},
): Promise<LayoutResult> {
  if (graph.nodes.length === 0) return emptyResult();

  const laidOut = await layoutElkGraph(graph, optionOverrides);
  if (!laidOut.children?.length) return emptyResult();

  const boxes = new Map<string, LayoutBox>();
  collectBoxes(laidOut, boxes);

  // Points come back absolute: `readLaidOutGraph` owns the
  // lowest-common-ancestor correction and is tested in `layoutReadability.test.ts`.
  // Do not re-derive the offset here.
  const edgeRoutes = new Map<string, LayoutPoint[]>();
  const labelCenters = new Map<string, LayoutPoint>();
  for (const edge of readLaidOutGraph(laidOut).edges) {
    edgeRoutes.set(
      edge.id,
      edge.points.map((point) => ({ x: point.x, y: point.y })),
    );
    if (edge.labelCenter) labelCenters.set(edge.id, edge.labelCenter);
  }

  return {
    boxes,
    edgeRoutes,
    labelCenters,
    handleOrder: readElkHandleOrder(laidOut),
    bounds: { width: laidOut.width ?? 0, height: laidOut.height ?? 0 },
  };
}
