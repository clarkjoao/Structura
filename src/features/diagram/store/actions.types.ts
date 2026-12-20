import type {
  Component,
  ComponentPatch,
  Connection,
  Diagram,
  Flow,
  FlowStep,
  ComponentType,
  Level,
  Folder,
  PanelKind,
  VersionDiff,
  VersionStatus,
  NodeLayout,
  IconDefinition,
  EdgeControlPoint,
  UserTemplate,
  ExternalLink,
} from "../model/diagram.types";
import type { ServiceDefinition } from "../model/service.types";
import type { DiagramLayoutSettings } from "../model/layout-settings";
import type { AlignMode, DistributeAxis, TidyShape } from "../utils/alignment";

/**
 * A reference the auto-layout decided on: `refId` stands for `originalId` in
 * `parentId`, and the edges from `sourceIds` (layout ids — a component, or
 * the api-group its endpoints collapse onto) to the original end on it.
 */
/** What `updateConnections` may change on a connection. */
export type ConnectionBatchPatch = Partial<Omit<Connection, "id" | "sourceId" | "targetId">>;

export interface AutoRefAssignment {
  refId: string;
  originalId: string;
  parentId: string | null;
  sourceIds: readonly string[];
}
import type { FlowCursor } from "../utils/flow-edit";
import type { MoveStepTarget } from "../utils/flow-move";
import type { FlowStoreResult, RecordedStepContent } from "./slices/flows.slice";
import type { NewConnectedComponent, NewConnectedEdge } from "./slices/components.slice";
import type { EdgeStyle } from "../model/connection.types";
import type { ClipboardEntry } from "./store.types";
import type { LegendOverridePatch } from "./slices/diagram.slice";

export interface AppActions {
  addDiagram: (
    name: string,
    level: Level,
    domain?: string,
    folderId?: string | null,
    description?: string,
    /**
     * `kind`: the diagram kind (ADR-0014); absent or malformed means freehand.
     * `direction`: the reading direction to start in; left to right is stored as none.
     */
    options?: { kind?: string; direction?: import("../model/diagram.types").DiagramDirection },
  ) => Diagram;
  addImportedDiagram: (diagram: Diagram) => Diagram;
  importDiagram: (diagram: Diagram) => Diagram;
  duplicateDiagram: (sourceId: string, name: string) => Diagram | null;
  openDiagram: (id: string) => void;
  updateDiagram: (id: string, patch: Partial<Pick<Diagram, "name" | "domain" | "level">>) => void;
  updateDiagramDescription: (diagramId: string, description: string) => void;
  setTextsVisible: (diagramId: string, visible: boolean) => void;
  setShowLegend: (diagramId: string, value: boolean | undefined) => void;
  setLegendOverride: (diagramId: string, key: string, patch: LegendOverridePatch) => void;
  /** Moves the diagram to the trash; `permanent` skips the trash (embed reset). */
  deleteDiagram: (id: string, options?: { permanent?: boolean }) => void;
  /** Puts a trashed diagram back. A folder that no longer exists sends it to the root. */
  restoreDiagram: (id: string) => boolean;
  /** Removes one trashed diagram for good. */
  purgeTrashedDiagram: (id: string) => void;
  emptyTrash: () => void;
  addFolder: (name: string, parentId: string | null, domain?: string) => Folder;
  renameFolder: (id: string, name: string) => void;
  deleteFolder: (id: string) => void;
  moveDiagram: (diagramId: string, folderId: string | null) => void;

  addComponent: (
    type: ComponentType,
    name: string,
    parentId: string | null,
    position?: { x: number; y: number },
    cloudServiceId?: string,
    panelKind?: PanelKind,
    flowShape?: import("../model/diagram.types").FlowNodeShape,
    /** Anything else the element's descriptor reads at creation (a k8s container's role, say). */
    createOptions?: import("@/features/elements/element.types").ElementCreateOptions,
  ) => Component;
  /** A new top-level component and an edge to it from `sourceId`, as one undo step. */
  addComponentConnectedFrom: (
    sourceId: string,
    request: NewConnectedComponent,
    edge: NewConnectedEdge,
  ) => { component: Component; connection: Connection | null };
  /** A new reference to an element, at a position in a parent; turns the original to ref mode. */
  addSharedRef: (
    elementId: string,
    parentId: string | null,
    position: { x: number; y: number },
  ) => Component | null;
  /** Ends a connection on a new reference to its target, placed beside its source. */
  routeConnectionThroughRef: (connectionId: string) => Component | null;
  updateComponent: (id: string, patch: ComponentPatch) => void;
  /**
   * One patch onto many components — or a patch per component, from a function of it — in one
   * `set()` and one history checkpoint, however many.
   */
  batchUpdateComponents: (
    ids: readonly string[],
    patch: ComponentPatch | ((component: Component) => ComponentPatch),
  ) => void;
  removeComponent: (id: string) => void;
  removeElements: (nodeIds: string[], edgeIds: string[]) => void;
  updateHandleOrder: (
    componentId: string,
    side: "incoming" | "outgoing",
    orderedConnectionIds: string[],
  ) => void;

  addExternalLink: (componentId: string, link: Omit<ExternalLink, "id">) => void;
  updateExternalLink: (
    componentId: string,
    linkId: string,
    patch: Partial<Omit<ExternalLink, "id">>,
  ) => void;
  removeExternalLink: (componentId: string, linkId: string) => void;

  /** `null` when the source is a type nothing may leave — see `canBeConnectionSource`. */
  addConnection: (
    sourceId: string,
    targetId: string,
    label: string,
    edgeStyle?: EdgeStyle,
    sides?: Pick<Connection, "sourceSide" | "targetSide">,
  ) => Connection | null;
  updateConnection: (id: string, patch: Partial<Omit<Connection, "id">>) => void;
  /**
   * Patches several connections as one undo step. The patch is one object for all of them, or a
   * function of each connection (for a change that depends on what it holds). The ends
   * (`sourceId`, `targetId`) are not patched here; like `updateConnection`, a patch's `style`
   * replaces the connection's style.
   */
  updateConnections: (
    ids: readonly string[],
    patch: ConnectionBatchPatch | ((connection: Readonly<Connection>) => ConnectionBatchPatch),
  ) => void;
  removeConnection: (id: string) => void;
  /** Source and target trade places, as one undo step. `false` when a connection rule refuses. */
  swapConnectionDirection: (id: string) => boolean;
  /** Colours the active scene's uncoloured connections by technology, as one undo step. */
  colorConnectionsByTechnology: () => number;
  /** One colour for every connection with this technology, or none (`null`); one undo step. */
  setTechnologyColor: (technology: string, color: string | null) => number;

  updateNodeLayout: (
    elementId: string,
    position: { x: number; y: number },
    dimensions?: { width: number; height: number },
    options?: { syncCanvas?: boolean },
  ) => void;
  batchUpdateNodeLayouts: (
    entries: Array<{
      elementId: string;
      position: { x: number; y: number };
      dimensions?: { width: number; height: number };
    }>,
  ) => void;
  /** `diagramId` defaults to the active diagram. Skips the write when the viewport is unchanged. */
  updateViewport: (viewport: { x: number; y: number; zoom: number }, diagramId?: string) => void;
  setEdgeControlPoints: (
    diagramId: string,
    connectionId: string,
    points: EdgeControlPoint[],
    options?: { history?: boolean },
  ) => void;
  addEdgeControlPoint: (
    diagramId: string,
    connectionId: string,
    point: EdgeControlPoint,
    index: number,
  ) => void;
  removeEdgeControlPoint: (diagramId: string, connectionId: string, pointId: string) => void;
  resetEdgeControlPoints: (
    diagramId: string,
    connectionId: string,
    options?: { history?: boolean },
  ) => void;
  setEdgeLabelOffset: (
    diagramId: string,
    connectionId: string,
    offset: number,
    options?: { history?: boolean },
  ) => void;
  /**
   * What an arrangement writes to edges after the positions, in one `set()`:
   * `updateHandleOrder`, `resetEdgeControlPoints`, then `setEdgeControlPoints`
   * and `setEdgeLabelOffset` without history, as those calls did one by one.
   */
  applyLayoutEdges: (diagramId: string, effects: LayoutEdgeEffects) => void;

  bringToFront: (elementId: string) => void;
  sendToBack: (elementId: string) => void;
  setNodeZIndex: (elementId: string, zIndex: number) => void;
  /** Align the selection's boxes to an edge or centre. One `set()`, one history checkpoint. */
  alignNodes: (ids: readonly string[], mode: AlignMode) => void;
  /** Equal gaps along an axis between three or more nodes. One `set()`, one checkpoint. */
  distributeNodes: (ids: readonly string[], axis: DistributeAxis) => void;
  /** Line the selection up in a row, a column or a grid. One `set()`, one checkpoint. */
  tidyNodes: (ids: readonly string[], shape: TidyShape) => void;
  fitGroupToChildren: (panelId: string) => void;
  applyAutoLayout: (
    layouts: Array<{
      elementId: string;
      x: number;
      y: number;
      width?: number;
      height?: number;
    }>,
    autoRefs?: readonly AutoRefAssignment[],
    options?: {
      layoutSettings?: DiagramLayoutSettings;
      history?: boolean;
      direction?: import("../model/diagram.types").DiagramDirection;
    },
  ) => void;
  /**
   * Writes the active diagram's layout settings without moving anything, as
   * one undo step — switching the arrange mode back to manual.
   */
  setLayoutSettings: (settings: DiagramLayoutSettings) => void;

  addService: (service: Omit<ServiceDefinition, "id">) => ServiceDefinition;
  updateService: (id: string, patch: Partial<Omit<ServiceDefinition, "id">>) => void;
  removeService: (id: string) => void;
  linkComponentToService: (componentId: string, serviceId: string | undefined) => void;
  linkComponentToDiagram: (componentId: string, diagramId: string | undefined) => void;
  setParent: (childId: string, parentId: string | null) => void;
  batchCommitNodeDrag: (
    entries: Array<{
      nodeId: string;
      newParentId: string | null;
      newPosition: { x: number; y: number };
    }>,
  ) => void;
  groupNodes: (componentIds: string[]) => string | null;
  ungroupNodes: (panelId: string) => void;

  /** Returns null when the target diagram does not exist. */
  addFlow: (
    diagramId: string,
    name: string,
    mermaid: string,
    steps?: Record<string, FlowStep>,
  ) => Flow | null;
  updateFlow: (id: string, patch: Partial<Omit<Flow, "id">>) => void;
  removeFlow: (id: string) => void;

  updateFlowStep: (flowId: string, stepId: string, patch: Partial<FlowStep>) => void;

  /** Opens one undo checkpoint for a whole editing session (see `flowsSlice`). */
  beginFlowSession: () => void;
  /** Keeps what the session wrote. */
  commitFlowSession: () => void;
  /** Puts the diagram back the way the session found it. */
  cancelFlowSession: () => void;

  recordFlowStep: (
    flowId: string,
    content: RecordedStepContent,
    cursor: FlowCursor,
  ) => FlowStoreResult;
  /** Writes a condition at the end of the cursor's sequence; one undo step. */
  recordFlowCondition: (
    flowId: string,
    cursor: FlowCursor,
    conditionLabel: string,
    branchLabels: readonly string[],
  ) => FlowStoreResult;
  undoLastRecordedStep: (flowId: string, cursor: FlowCursor) => FlowStoreResult;
  insertFlowStepAt: (flowId: string, target: MoveStepTarget) => FlowStoreResult;
  moveFlowStep: (flowId: string, stepId: string, target: MoveStepTarget) => FlowStoreResult;
  removeFlowSteps: (flowId: string, stepIds: readonly string[]) => FlowStoreResult;
  addFlowBranch: (flowId: string, conditionStepId: string, label: string) => FlowStoreResult;
  removeFlowBranch: (
    flowId: string,
    conditionStepId: string,
    branchIndex: number,
  ) => FlowStoreResult;
  setFlowBranchLabel: (
    flowId: string,
    conditionStepId: string,
    branchIndex: number,
    label: string,
  ) => void;
  convertStepToCondition: (
    flowId: string,
    stepId: string,
    conditionLabel: string,
    branchLabels: readonly string[],
  ) => FlowStoreResult;

  insertPattern: (
    template:
      | import("../model/pattern-fragment.types").PatternFragment
      | import("../model/diagram.types").UserTemplate,
    position: { x: number; y: number },
  ) => string[];

  insertGeneratedGraph: (
    nodes: import("./slices/generated-graph.slice").GeneratedNodeInput[],
    edges: import("./slices/generated-graph.slice").GeneratedEdgeInput[],
    options?: import("./slices/generated-graph.slice").InsertGeneratedGraphOptions,
  ) => import("./slices/generated-graph.slice").GeneratedGraphResult;

  applyGraphChanges: (
    changes: import("./slices/generated-graph.slice").GraphChanges,
    /** Another diagram than the active one (a plugin keeping several in sync). */
    diagramId?: string,
    /** Write into the Version with this key (created if absent) instead of the active context. */
    version?: import("./slices/generated-graph.slice").GraphChangesVersionTarget | "base",
  ) => import("./slices/generated-graph.slice").GraphChangesResult;

  /**
   * Applies a diagram kind's change set (ADR-0014) to a diagram, the active one by default.
   * `history: false` amends the last checkpoint: a kind's derivation and arrangement after an
   * edit, reverted with that edit by one undo.
   */
  applyKindEdit: (
    edit: import("../model/kind-edit.types").KindEdit,
    options?: { diagramId?: string; history?: boolean },
  ) => import("../model/kind-edit.types").KindEditResult;
  /**
   * Switches a kind diagram to its kind's editor or to freehand, with `edit` (the return's
   * arrangement and derivation) in the same undo step. A diagram without a kind is left alone.
   */
  setKindMode: (
    diagramId: string,
    mode: "kind" | "freehand",
    edit?: import("../model/kind-edit.types").KindEdit,
  ) => import("../model/kind-edit.types").KindEditResult;

  undo: () => void;
  redo: () => void;
  pushHistoryBoundary: () => void;

  copyToClipboard: (componentIds: string[]) => void;
  pasteFromClipboard: (
    position?: { x: number; y: number },
    options?: { preserveParentWhenMissing?: boolean },
  ) => string[];
  importDrawioResult: (
    components: Component[],
    connections: Connection[],
    layouts: NodeLayout[],
  ) => string[];
  importMermaidSequenceResult: (
    components: Component[],
    connections: Connection[],
    steps: Record<string, FlowStep>,
    entryStepId: string,
    flowName: string,
    layouts: NodeLayout[],
  ) => string;
  clearClipboard: () => void;
  hydrateClipboard: (entry: ClipboardEntry) => void;

  addVersion: (name: string) => VersionDiff;
  duplicateVersion: (versionId: string, name?: string) => VersionDiff | null;
  removeVersion: (versionId: string) => void;
  mergeVersionIntoBase: (versionId: string) => boolean;
  setVersionStatus: (versionId: string, status: VersionStatus | null) => void;
  carryActiveVersionKey: (fromDiagramId: string, toDiagramId: string) => void;
  removeVersionByKey: (diagramId: string, key: string) => void;
  setActiveVersionByKey: (diagramId: string, key: string | null) => void;
  keepVersionCopy: (versionId: string, elementId: string) => void;
  takeBaseVersion: (versionId: string, elementId: string) => void;
  setActiveVersion: (versionId: string | null) => void;
  setCompareVersion: (versionId: string | null) => void;
  renameVersion: (versionId: string, name: string) => void;
  addComponentToVersion: (versionId: string, component: Component, layout: NodeLayout) => void;
  removeComponentFromVersion: (versionId: string, componentId: string) => void;
  addConnectionToVersion: (versionId: string, connection: Connection) => void;
  removeConnectionFromVersion: (versionId: string, connectionId: string) => void;
  updateVersionNodeLayout: (
    versionId: string,
    elementId: string,
    position: { x: number; y: number },
    dimensions?: { width: number; height: number },
  ) => void;

  addIcon: (diagramId: string, icon: IconDefinition) => void;
  removeIcon: (diagramId: string, iconId: string) => void;
  updateIconName: (diagramId: string, iconId: string, name: string) => void;
  incrementIconUsage: (diagramId: string, iconId: string) => void;
  decrementIconUsage: (diagramId: string, iconId: string) => void;

  saveUserTemplate: (template: UserTemplate) => void;
  updateUserTemplate: (
    id: string,
    patch: Partial<Pick<UserTemplate, "name" | "description" | "category">>,
  ) => void;
  deleteUserTemplate: (id: string) => void;
}

/** The edge writes of one arrangement (`applyLayoutEdges`). */
export interface LayoutEdgeEffects {
  /** Handle orders on the active diagram, as `updateHandleOrder` writes them. */
  handleOrders: ReadonlyArray<{
    componentId: string;
    side: "incoming" | "outgoing";
    connectionIds: string[];
  }>;
  /**
   * Takes an undo checkpoint even when no route is cleared — a reroute that only reorders slots.
   * An arrangement already took one with its positions.
   */
  checkpoint?: boolean;
  /** Connections whose control points are cleared, as `resetEdgeControlPoints` does. */
  resetConnectionIds: readonly string[];
  /** Routes written after the resets, with the label's offset where ELK placed it. */
  routes: ReadonlyArray<{
    connectionId: string;
    points: EdgeControlPoint[];
    labelOffset?: number;
  }>;
}
