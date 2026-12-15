import type {
  Component,
  ComponentType,
  Flow,
  FlowConditionKind,
  FlowNodeShape,
  FlowStep,
  FlowStepType,
  Connection,
  Diagram,
  NodeLayout,
  PanelKind,
  VersionDiff,
  VersionStatus,
} from "../../model/diagram.types";
import type { ConnectionInteraction, ConnectionKind } from "../../model/connection.types";
import type { BoundaryType } from "../../model/boundary-type";
import { canContain } from "@/features/elements/containment";
import {
  isAwsComponent,
  isAzureComponent,
  isC4Component,
  isDbTableComponent,
  isGcpComponent,
  isPanelComponent,
} from "../../model/component.guards";
import { generateId } from "../../utils/generate-id";
import { stepsToMermaid } from "../../utils/flow-mermaid";
import { canBeConnectionSource } from "../../model/connection-rules";
import type { AppState } from "../store.types";
import { STRUCTURAL_MUTATION_MARKER } from "../store.constants";
import { pushHistory } from "./history.slice";
import { getActiveDiagram, touchDiagram } from "../helpers/get-active-diagram";
import {
  resolveActiveVersion,
  resolveComponent,
  writableComponent,
  writableNodeLayout,
  writeComponentAndLayout,
} from "../helpers/version-helpers";
import { nextVersionColor } from "../../utils/version.utils";
import { cloudServiceIdClearingPatch } from "../../model/cloud-service-id";
import { buildComponentForType, removeElementsInDraft } from "./components.slice";

/**
 * A node of a graph produced outside the store — the LLM diagram generator and
 * plugin importers. `externalId` is the producer's own id; the store mints the
 * real component id and reports the mapping back.
 */
export interface GeneratedNodeInput {
  externalId: string;
  type: ComponentType;
  name: string;
  description?: string;
  parentExternalId: string | null;
  panelKind?: PanelKind;
  /** What a panel stands for (plugin API 1.27); ignored on other types. */
  boundaryType?: BoundaryType;
  /** The domain a panel names itself (plugin API 1.28); ignored on other types. */
  domain?: string;
  /** A custom icon from the icon library (plugin API 1.27); the caller checks it exists. */
  customIconId?: string;
  /** Shape of a `process-node` (plugin API 1.24); ignored on other types. */
  flowShape?: FlowNodeShape;
  /** Columns of a `db-table` (plugin API 1.26); ignored on other types. */
  columns?: ReadonlyArray<{
    name: string;
    dataType?: string;
    primaryKey?: boolean;
    foreignKey?: boolean;
    unique?: boolean;
    nullable?: boolean;
  }>;
  technology?: string;
  /** Cloud provider service id (`cloudServiceId` on the component after F6b). */
  cloudServiceId?: string;
  /** The diagram this component opens (drill-down); the caller checks it exists. */
  linkedDiagramId?: string;
  /** Position is relative to the parent, like React Flow child nodes. */
  x: number;
  y: number;
  width?: number;
  height?: number;
}

export interface GeneratedEdgeInput {
  sourceExternalId: string;
  targetExternalId: string;
  label: string;
  /** Names the connection for generated flow steps (plugin API 1.25). */
  externalId?: string;
  interaction?: ConnectionInteraction;
  kind?: ConnectionKind;
  technology?: string;
}

/** One step of a generated flow; references are external ids (or existing ids, `linkExisting`). */
export interface GeneratedFlowStepInput {
  key: string;
  kind: FlowStepType;
  title?: string;
  componentKey?: string;
  connectionKey?: string;
  note?: string;
  description?: string;
  payload?: string;
  payloadDirection?: "request" | "response";
  duration?: string;
  isAsync?: boolean;
  /** Another step's key. */
  next?: string;
  branches: Array<{ label: string; next: string }>;
  conditionKind?: FlowConditionKind;
  conditionLabel?: string;
}

export interface GeneratedFlowInput {
  name: string;
  description?: string;
  entryKey: string;
  steps: GeneratedFlowStepInput[];
}

export interface InsertGeneratedGraphOptions {
  /**
   * Resolve a parent or edge endpoint that is not in the batch against the
   * active diagram's existing component ids (plugin imports connect to what is
   * already drawn). Off by default: a generator's ids are its own, and must
   * never bind to an existing component by coincidence.
   */
  linkExisting?: boolean;
  /** Flows over the generated (or, with `linkExisting`, existing) elements; base only. */
  flows?: readonly GeneratedFlowInput[];
}

export interface GeneratedGraphResult {
  componentIdByExternalId: Record<string, string>;
  componentIds: string[];
  connectionIds: string[];
  /** Flows written. */
  flowIds: string[];
  /** Flows not written because a Version was shown (flows belong to the base). */
  skippedFlows: number;
}

/** Fields an external producer may change on a component it created (see `applyGraphChanges`). */
export interface GeneratedNodeUpdate {
  id: string;
  name?: string;
  description?: string;
  technology?: string;
  /** Catalog service; written through `cloudServiceIdWrite`, an empty string clears it. */
  cloudServiceId?: string;
  /** The diagram the component opens (drill-down); an empty string clears it. */
  linkedDiagramId?: string;
}

export interface GeneratedNodeMove {
  id: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
}

/** Several kinds of change to the active diagram, applied as one undo step. */
export interface GraphChanges {
  remove?: string[];
  disconnect?: string[];
  update?: GeneratedNodeUpdate[];
  move?: GeneratedNodeMove[];
  add?: GeneratedNodeInput[];
  /** Ends are external ids of `add`, or existing component ids. */
  connect?: GeneratedEdgeInput[];
}

/** A Version to write into instead of the active context, found by `key` (created if absent). */
export interface GraphChangesVersionTarget {
  key: string;
  /** The Version's name; the key when a new Version gets none. Kept when omitted. */
  name?: string;
  /** Kept when omitted; null clears it. */
  status?: VersionStatus | null;
  ownerPluginId?: string;
  /** Empty the Version first, so the changes are its whole content. */
  reset?: boolean;
}

export interface GraphChangesResult {
  componentIdByExternalId: Record<string, string>;
  /** Per `connect` entry, in order: the connection created, or null when its ends did not resolve. */
  connectionIds: Array<string | null>;
  /** The Version written, when a version target was given. */
  versionId?: string;
}

const EMPTY_RESULT: GeneratedGraphResult = {
  componentIdByExternalId: {},
  componentIds: [],
  connectionIds: [],
  flowIds: [],
  skippedFlows: 0,
};

/**
 * Writes generated nodes and edges into a draft that already has its history pushed.
 * Returns, per input edge, the connection it created or null.
 */
function insertGeneratedGraphInDraft(
  diagram: Diagram,
  scene: VersionDiff | null,
  nodes: readonly GeneratedNodeInput[],
  edges: readonly GeneratedEdgeInput[],
  componentIdByExternalId: Record<string, string>,
  linkExisting: boolean,
): Array<string | null> {
  const typeByExternalId = new Map(nodes.map((n) => [n.externalId, n.type]));
  /** Store id and type of an external id: in the batch, else (if allowed) already drawn. */
  const resolve = (externalId: string): { id: string; type: string } | null => {
    const batchId = componentIdByExternalId[externalId];
    if (batchId) return { id: batchId, type: typeByExternalId.get(externalId)! };
    if (!linkExisting) return null;
    const existing = resolveComponent(diagram, scene, externalId);
    return existing ? { id: existing.id, type: existing.type } : null;
  };

  for (const node of nodes) {
    const id = componentIdByExternalId[node.externalId];
    const parent = node.parentExternalId === null ? null : resolve(node.parentExternalId);
    // A typed container refuses what it does not take: top level instead.
    const parentId = parent && canContain(parent.type, node.type) ? parent.id : null;

    const { component } = buildComponentForType(
      id,
      node.type,
      node.name,
      parentId,
      node.panelKind,
      node.cloudServiceId,
      node.flowShape,
    );

    if (node.description !== undefined) component.description = node.description;
    if (node.boundaryType && isPanelComponent(component)) {
      component.boundaryType = node.boundaryType;
    }
    if (node.domain && isPanelComponent(component)) component.domain = node.domain;
    if (node.technology !== undefined) setTechnology(component, node.technology);
    if (node.linkedDiagramId) component.linkedDiagramId = node.linkedDiagramId;
    if (node.customIconId) component.customIconId = node.customIconId;
    if (node.columns && isDbTableComponent(component)) {
      component.columns = node.columns.map((column) => ({
        id: generateId("col"),
        name: column.name,
        dataType: column.dataType ?? "",
        ...(column.primaryKey ? { isPrimaryKey: true } : {}),
        ...(column.foreignKey ? { isForeignKey: true } : {}),
        ...(column.unique ? { unique: true } : {}),
        ...(column.nullable ? { nullable: true } : {}),
      }));
    }

    const layout: NodeLayout = {
      elementId: id,
      x: node.x,
      y: node.y,
      ...(node.width !== undefined ? { width: node.width } : {}),
      ...(node.height !== undefined ? { height: node.height } : {}),
    };

    writeComponentAndLayout(diagram, scene, component, layout);
  }

  return edges.map((edge) => {
    const source = resolve(edge.sourceExternalId);
    const target = resolve(edge.targetExternalId);
    if (!source || !target) return null;
    // An edge out of a note, a JSON viewer or a db-table is one the canvas
    // can never draw — it would be created and then silently dropped by
    // React Flow. A generated graph is the path that produced these in
    // practice, so it is dropped here with the unresolvable endpoints.
    if (!canBeConnectionSource(source.type)) return null;
    const connection: Connection = {
      id: generateId("conn"),
      sourceId: source.id,
      targetId: target.id,
      label: edge.label,
      ...(edge.interaction !== undefined ? { interaction: edge.interaction } : {}),
      ...(edge.kind !== undefined ? { kind: edge.kind } : {}),
      ...(edge.technology !== undefined ? { technology: edge.technology } : {}),
    };
    if (scene) scene.addedConnections[connection.id] = connection;
    else diagram.snapshot.connections[connection.id] = connection;
    return connection.id;
  });
}

/**
 * Writes generated flows (plugin API 1.25) into a draft whose history is already pushed: step ids
 * minted, element and connection references resolved (the batch first, then existing ids when
 * `linkExisting`), a reference that does not resolve dropped from its step. Returns the flow ids.
 */
function writeGeneratedFlowsInDraft(
  diagram: Diagram,
  flows: readonly GeneratedFlowInput[],
  componentIdByExternalId: Record<string, string>,
  connectionIdByExternalId: Record<string, string>,
  linkExisting: boolean,
): string[] {
  const { components, connections } = diagram.snapshot;
  const componentRef = (key: string | undefined) => {
    if (key === undefined) return undefined;
    const batch = componentIdByExternalId[key];
    if (batch) return batch;
    return linkExisting && components[key] ? key : undefined;
  };
  const connectionRef = (key: string | undefined) => {
    if (key === undefined) return undefined;
    const batch = connectionIdByExternalId[key];
    if (batch) return batch;
    return linkExisting && connections[key] ? key : undefined;
  };

  return flows.map((input) => {
    const stepIdByKey = new Map(input.steps.map((step) => [step.key, generateId("step")]));
    const steps: Record<string, FlowStep> = {};
    for (const step of input.steps) {
      const id = stepIdByKey.get(step.key)!;
      const componentId = componentRef(step.componentKey);
      const connectionId = connectionRef(step.connectionKey);
      const next = step.next ? stepIdByKey.get(step.next) : undefined;
      const branches = step.branches.flatMap((branch) => {
        const nextId = stepIdByKey.get(branch.next);
        return nextId ? [{ label: branch.label, nextId }] : [];
      });
      steps[id] = {
        id,
        type: step.kind,
        ...(step.title !== undefined ? { title: step.title } : {}),
        ...(componentId ? { componentId } : {}),
        ...(connectionId ? { connectionId } : {}),
        ...(step.note !== undefined ? { note: step.note } : {}),
        ...(step.description !== undefined ? { description: step.description } : {}),
        ...(step.payload !== undefined ? { payload: step.payload } : {}),
        ...(step.payloadDirection ? { payloadDirection: step.payloadDirection } : {}),
        ...(step.duration !== undefined ? { duration: step.duration } : {}),
        ...(step.isAsync ? { isAsync: true } : {}),
        ...(next ? { next } : {}),
        ...(branches.length > 0 ? { branches } : {}),
        ...(step.conditionKind ? { conditionKind: step.conditionKind } : {}),
        ...(step.conditionLabel !== undefined ? { conditionLabel: step.conditionLabel } : {}),
      };
    }
    const flow: Flow = {
      id: generateId("flow"),
      name: input.name,
      mermaid: "",
      diagramId: diagram.id,
      entryStepId: stepIdByKey.get(input.entryKey) ?? Object.keys(steps)[0],
      steps,
      ...(input.description !== undefined ? { description: input.description } : {}),
    };
    flow.mermaid = stepsToMermaid(flow, components, connections);
    diagram.snapshot.flows[flow.id] = flow;
    return flow.id;
  });
}

/**
 * Type-based guards, not a cloud registry lookup: the registry
 * is only populated once `features/cloud/bootstrap` has run — so it
 * answers differently in the app and under test.
 */
function setTechnology(component: Component, technology: string): void {
  if (
    isC4Component(component) ||
    isAwsComponent(component) ||
    isGcpComponent(component) ||
    isAzureComponent(component)
  ) {
    component.technology = technology;
  }
}

export const generatedGraphSlice = (
  set: (fn: (state: AppState) => void) => void,
  _get: () => AppState,
) => ({
  /**
   * Inserts a whole generated graph in one mutation. Doing it node-by-node
   * through `addComponent` would push one undo checkpoint per node and blow
   * past MAX_HISTORY_STEPS on any diagram of interesting size; here the whole
   * generation is a single undo step.
   */
  insertGeneratedGraph: (
    nodes: GeneratedNodeInput[],
    edges: GeneratedEdgeInput[],
    options: InsertGeneratedGraphOptions = {},
  ): GeneratedGraphResult => {
    // Edges alone can only land when they may connect components already drawn.
    if (nodes.length === 0 && (edges.length === 0 || !options.linkExisting)) {
      return EMPTY_RESULT;
    }

    const componentIdByExternalId: Record<string, string> = {};
    for (const node of nodes) {
      componentIdByExternalId[node.externalId] = generateId("el");
    }
    let connectionIds: Array<string | null> = [];
    let flowIds: string[] = [];
    let skippedFlows = 0;
    let committed = false;
    const flows = options.flows ?? [];

    set((state) => {
      const diagram = getActiveDiagram(state);
      if (!diagram) return;
      committed = true;

      const scene = resolveActiveVersion(diagram);
      if (!scene) pushHistory(state, STRUCTURAL_MUTATION_MARKER);
      connectionIds = insertGeneratedGraphInDraft(
        diagram,
        scene,
        nodes,
        edges,
        componentIdByExternalId,
        options.linkExisting === true,
      );
      if (flows.length > 0 && !scene) {
        const connectionIdByExternalId: Record<string, string> = {};
        edges.forEach((edge, index) => {
          const id = connectionIds[index];
          if (edge.externalId !== undefined && id) connectionIdByExternalId[edge.externalId] = id;
        });
        flowIds = writeGeneratedFlowsInDraft(
          diagram,
          flows,
          componentIdByExternalId,
          connectionIdByExternalId,
          options.linkExisting === true,
        );
      } else if (scene) {
        skippedFlows = flows.length;
      }
      touchDiagram(diagram);
    });

    if (!committed) {
      return EMPTY_RESULT;
    }

    return {
      componentIdByExternalId,
      componentIds: nodes.map((node) => componentIdByExternalId[node.externalId]),
      connectionIds: connectionIds.filter((id): id is string => id !== null),
      flowIds,
      skippedFlows,
    };
  },

  /**
   * Removes, updates, moves, adds and connects in one mutation and one undo step — for
   * producers that keep a diagram in sync with an outside source (a plugin syncing a
   * folder of manifests). Ids that are not in the diagram are skipped. Adds link to
   * existing components (`linkExisting`).
   */
  applyGraphChanges: (
    changes: GraphChanges,
    diagramId?: string,
    /** A Version by key instead of the active context, or "base" for the base even while a Version is shown. */
    version?: GraphChangesVersionTarget | "base",
  ): GraphChangesResult => {
    const add = changes.add ?? [];
    const componentIdByExternalId: Record<string, string> = {};
    for (const node of add) componentIdByExternalId[node.externalId] = generateId("el");
    let connectionIds: Array<string | null> = (changes.connect ?? []).map(() => null);
    let versionId: string | undefined;

    set((state) => {
      // `diagramId`: another diagram than the active one — a plugin keeps several in sync.
      const d =
        diagramId === undefined ? getActiveDiagram(state) : (state.diagrams[diagramId] ?? null);
      if (!d) return;
      pushHistory(state, STRUCTURAL_MUTATION_MARKER, d);
      const scene =
        version === "base" ? null : version ? versionByKey(d, version) : resolveActiveVersion(d);
      versionId = version && version !== "base" ? scene?.id : undefined;

      const exists = (id: string) => resolveComponent(d, scene, id) !== undefined;
      const remove = (changes.remove ?? []).filter(exists);
      const connections = scene
        ? { ...d.snapshot.connections, ...scene.addedConnections }
        : d.snapshot.connections;
      const disconnect = (changes.disconnect ?? []).filter((id) => connections[id] !== undefined);
      if (remove.length > 0 || disconnect.length > 0)
        removeElementsInDraft(state, d, remove, disconnect, scene);

      for (const update of changes.update ?? []) {
        // Inside a Version, updating a base element copies it there (copy-on-write).
        const component = writableComponent(d, scene, update.id)?.component;
        if (!component) continue;
        if (update.name !== undefined) component.name = update.name;
        if (update.description !== undefined) component.description = update.description;
        if (update.technology !== undefined) setTechnology(component, update.technology);
        if (update.cloudServiceId !== undefined) {
          Object.assign(component, cloudServiceIdClearingPatch(update.cloudServiceId));
        }
        if (update.linkedDiagramId !== undefined && component.type !== "external-element") {
          component.linkedDiagramId = update.linkedDiagramId || undefined;
        }
      }

      let moved = false;
      for (const move of changes.move ?? []) {
        if (!Number.isFinite(move.x) || !Number.isFinite(move.y)) continue;
        const layout = writableNodeLayout(d, scene, move.id);
        if (!layout) continue;
        layout.x = move.x;
        layout.y = move.y;
        if (move.width !== undefined) layout.width = move.width;
        if (move.height !== undefined) layout.height = move.height;
        moved = true;
      }
      // The canvas keeps a local copy of node positions; tell it these did not come from
      // the pointer (see `applyAutoLayout`).
      if (moved) state._lastLayoutWriteAt = (state._lastLayoutWriteAt ?? 0) + 1;

      connectionIds = insertGeneratedGraphInDraft(
        d,
        scene,
        add,
        changes.connect ?? [],
        componentIdByExternalId,
        true,
      );
      touchDiagram(d);
    });

    return versionId === undefined
      ? { componentIdByExternalId, connectionIds }
      : { componentIdByExternalId, connectionIds, versionId };
  },
});

/** The Version with `target.key`, created when absent, its name, status and owner set; emptied on `reset`. */
function versionByKey(d: Diagram, target: GraphChangesVersionTarget): VersionDiff {
  d.versions ??= {};
  const versions = d.versions;
  let version = Object.values(versions).find((v) => v.key === target.key);
  if (!version) {
    const id = generateId("version");
    version = {
      id,
      name: target.name ?? target.key,
      color: nextVersionColor(Object.keys(versions).length),
      createdAt: Date.now(),
      addedComponents: {},
      addedConnections: {},
      removedComponentIds: [],
      removedConnectionIds: [],
      nodeLayouts: {},
      key: target.key,
    };
    versions[id] = version;
    version = versions[id]!;
  }
  if (target.name !== undefined) version.name = target.name;
  if (target.status === null) delete version.status;
  else if (target.status !== undefined) version.status = target.status;
  if (target.ownerPluginId) version.ownerPluginId = target.ownerPluginId;
  if (target.reset) {
    version.addedComponents = {};
    version.addedConnections = {};
    version.removedComponentIds = [];
    version.removedConnectionIds = [];
    version.nodeLayouts = {};
    delete version.modifiedComponents;
    delete version.modifiedConnections;
    delete version.baseHashes;
  }
  return version;
}
