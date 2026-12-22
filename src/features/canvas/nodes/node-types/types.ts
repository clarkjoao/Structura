import type { CSSProperties } from "react";
import type { NodeTypes } from "@xyflow/react";
import type {
  CompareElementVisual,
  Component,
  ComponentPatch,
  ComponentType,
  Diagram,
  DiagramModel,
  EndpointCall,
  FlowStep,
  NodeLayout,
  NamedRef,
} from "@/features/diagram";
import type { FlowHighlight, FlowBadges, CoverageInfo } from "../../flow/flowState";
import type { NodeHandleSpec } from "./handle-spec";

export type { FlowHighlight, FlowBadges, CoverageInfo };

export interface NodeBuildContext {
  diagram: Diagram | DiagramModel;

  /** Subset of Flow needed by descriptors — avoids full array as dependency. */
  flows: { id: string; name: string }[];
  /**
   * The steps calling each route, indexed once for the whole diagram.
   *
   * Built here rather than per node so the walk happens once, and kept apart
   * from `flows` above, which is deliberately narrowed to keep its identity
   * stable across renders. Holds the calls rather than only their names: a
   * route offers to *play* what runs through it, and a name cannot be played.
   */
  endpointCallsByRoute: Map<string, EndpointCall[]>;

  resolvedComponents: Record<string, Component>;
  resolvedNodeLayouts: Record<string, NodeLayout>;

  versionBadgeByComponentId: Record<string, { name: string; color: string }>;

  compareVisualByComponentId?: Record<string, CompareElementVisual>;
  isCompareMode?: boolean;
  /**
   * True on a read-only surface (viewer, embed). The editor
   * measures its own nodes and writes the box back; a reader only draws the box
   * it was given, so it is the one that has to hold a node to that box.
   */
  isReader?: boolean;
  /**
   * Names only: what a node shows of the service and linked diagram it points
   * at. The editor hands in the workspace; a reader hands in the names its
   * payload carried (`ReaderCatalog`). Narrowed to the name on purpose — a node
   * that read anything else would draw something a reader cannot have.
   */
  services: Readonly<Record<string, NamedRef>>;
  allDiagrams: Readonly<Record<string, NamedRef>>;
  /**
   * The live diagram behind an id, editor only. A reader has names but not the workspace, so it
   * cannot tell a deleted target from one it was never given: absent there, nothing is flagged broken.
   */
  lookupDiagram?: (diagramId: string) => Pick<Diagram, "snapshot"> | undefined;
  selectedNodeId: string | null;
  selectedNodeIds: Set<string>;
  dragTargetPanelId: string | null;

  unparentCandidatePanelId: string | null;
  panelIds: Set<string>;
  connectionCounts: Record<string, import("../../edges/connectionDerivations").ConnectionCounts>;

  effectiveHandleOrder: Record<string, { incoming: string[]; outgoing: string[] }>;

  onReorderHandle?: (
    nodeId: string,
    side: "incoming" | "outgoing",
    connId: string,
    direction: "up" | "down",
  ) => void;
  isPlaying: boolean;
  isRecording: boolean;
  flowHighlight: FlowHighlight;
  activeStep: FlowStep | null;
  flowBadges: FlowBadges | null;
  coverage: CoverageInfo | null;
  handleDrillDown: (id: string) => void;
  navigateToDiagram?: (diagramId: string, nodeId?: string) => void;
  onRecordHandleClick?: (nodeId: string, handleId: string) => void;
  onPanelCollapseToggle?: (panelId: string) => void;

  onPlayFlow?: (flowId: string) => void;

  onAddEndpointToGroup?: (groupId: string) => void;

  setNoteInlineEditingId?: (id: string | null) => void;

  setJsonViewerInlineEditingId?: (id: string | null) => void;

  updateComponent?: (id: string, patch: ComponentPatch) => void;

  childrenIndex: Map<string, Set<string>>;
}

export interface NodeTypeDescriptor {
  rfType: string;

  /** React component rendered for this node; uses React Flow's own NodeTypes value contract. */
  component: NodeTypes[string];

  matches: (type: ComponentType) => boolean;
  zIndex: number | ((comp: Component) => number);
  connectable: boolean;

  /**
   * The handles this type's component renders.
   *
   * Declared here rather than left to emerge from each component, because the
   * slot `buildEdgeHandleAssignments` reaches for has to name a handle that
   * exists: React Flow refuses an edge whose handle is missing (error #008) and
   * drops it with nothing but a console warning. `handle-spec.test.ts` and
   * `handle-spec.render.test.tsx` hold the declaration to both sides.
   */
  handles: NodeHandleSpec;

  canHaveParent: boolean;

  canBeParent: boolean;

  /** See `ElementCanvasSlice.acceptsChildren`: set, the type is a typed container. */
  acceptsChildren?: readonly string[];

  /** See `ElementCanvasSlice.collapsible`. */
  collapsible?: boolean;

  /** See `ElementCanvasSlice.tabOnCompactParent`. */
  tabOnCompactParent?: (comp: Component) => boolean;

  buildData: (comp: Component, ctx: NodeBuildContext) => Record<string, unknown>;

  buildStyle?: (comp: Component, ctx: NodeBuildContext) => CSSProperties | undefined;

  defaultSize?: { width: number; height: number };

  defaultData?: Partial<Record<string, unknown>>;

  draggable?: boolean;

  selectable?: boolean;

  focusable?: boolean;

  dragHandle?: string;
}
