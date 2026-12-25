import type { PersistStorage, StorageValue } from "zustand/middleware";
import type { FreshWorkspace } from "./seedWorkspace";
import type { IStoragePort } from "@/infrastructure/persistence/IStoragePort";
import { LocalStorageAdapter } from "@/infrastructure/persistence/LocalStorageAdapter";
import { isBrowserWorkspaceStorage } from "@/infrastructure/persistence/BrowserWorkspaceStorage";
import { WorkspaceStorage } from "@/infrastructure/persistence/workspaceStorage";
import {
  clearLocalStorageDiagramSyncTimestamp,
  recordLocalStorageDiagramSyncSuccess,
} from "@/infrastructure/persistence/localStorageSyncTimestamp";
import { useIconStore } from "./icon-store";
import type {
  Diagram,
  Component,
  Connection,
  IconDefinition,
  NodeLayout,
} from "../model/diagram.types";
import { CODE_ELEMENT_KINDS } from "../model/component.types";
import type { Point, EdgeControlPoint } from "../model/layout.types";
import type { DiagramStore } from "./store.types";
import type { ServiceDefinition } from "../model/service.types";
import { ServiceSource } from "../enums";
import { generateId } from "../utils/generate-id";
import { reparentOrphanDiagrams } from "./helpers/reparent-orphan-diagram";
import { migrateFlow } from "../utils/flow-migration";
import { migrateConnectionsSemantics } from "../utils/connection-semantics-migration";
import { useSaveStatusStore } from "./saveStatus.store";
import {
  isOriginStorageFull,
  isQuotaExceededError,
} from "@/infrastructure/persistence/storageQuota";
import { PERSIST_DEBOUNCE_MS } from "@/lib/timing.constants";

export const PERSIST_KEY = "diagram-store";

export const PERSIST_SCHEMA_VERSION = 17;

export type PersistedDiagramStoreSlice = ReturnType<typeof partializeState>;

function partializeState(state: DiagramStore) {
  return {
    diagrams: state.diagrams,
    folders: state.folders,
    userTemplates: state.userTemplates,
    services: state.services,
    activeDiagramId: state.activeDiagramId,
  };
}

export function buildPersistStoragePayload(state: DiagramStore): {
  state: PersistedDiagramStoreSlice;
  version: number;
} {
  return {
    state: partializeState(state),
    version: PERSIST_SCHEMA_VERSION,
  };
}

function migrateServiceSources(state: DiagramStore): DiagramStore {
  Object.values(state.services).forEach((service) => {
    const svc = service as ServiceDefinition;
    if (svc.sources && svc.sources.length > 0) return;
    if (svc.source) {
      svc.sources = [{ type: svc.source, sourceId: svc.sourceId }];
      return;
    }
    svc.sources = [{ type: ServiceSource.Manual }];
  });
  return state;
}

function migrateDiagramCreatedAt(state: DiagramStore): DiagramStore {
  Object.values(state.diagrams ?? {}).forEach((d) => {
    const diagram = d as Diagram & { createdAt?: number };
    if (!diagram.createdAt) diagram.createdAt = diagram.updatedAt;
  });
  return state;
}

function migrateNodeLayoutsFromArray(state: DiagramStore): DiagramStore {
  Object.values(state.diagrams ?? {}).forEach((d) => {
    const diagram = d as Diagram & { nodeLayouts: unknown };
    if (Array.isArray(diagram.nodeLayouts)) {
      const arr = diagram.nodeLayouts as NodeLayout[];
      (diagram as Diagram).nodeLayouts = Object.fromEntries(arr.map((nl) => [nl.elementId, nl]));
    }
  });
  return state;
}

function migrateConnectionStyles(state: DiagramStore): DiagramStore {
  Object.values(state.diagrams ?? {}).forEach((d) => {
    const diagram = d as Diagram;
    Object.values(diagram.snapshot.connections ?? {}).forEach((conn) => {
      type LegacyConn = Connection & {
        edgeStyle?: string;
        strokeStyle?: string;
        strokeWidth?: number;
        markerEnd?: string;
        markerStart?: string;
        animated?: boolean;
      };
      const c = conn as LegacyConn;
      const hasLoose =
        c.edgeStyle !== undefined ||
        c.strokeStyle !== undefined ||
        c.strokeWidth !== undefined ||
        c.markerEnd !== undefined ||
        c.markerStart !== undefined ||
        c.animated !== undefined;
      if (hasLoose) {
        (c as { style?: object }).style = {
          edgeStyle: c.edgeStyle,
          strokeStyle: c.strokeStyle,
          strokeWidth: c.strokeWidth,
          markerEnd: c.markerEnd,
          markerStart: c.markerStart,
          animated: c.animated,
          ...c.style,
        };
        delete c.edgeStyle;
        delete c.strokeStyle;
        delete c.strokeWidth;
        delete c.markerEnd;
        delete c.markerStart;
        delete c.animated;
      }
    });
  });
  return state;
}

function migrateComponentDimensions(state: DiagramStore): DiagramStore {
  Object.values(state.diagrams ?? {}).forEach((d) => {
    const diagram = d as Diagram;
    Object.values(diagram.snapshot.components ?? {}).forEach((comp) => {
      type LegacyComp = Component & { width?: number; height?: number };
      const co = comp as LegacyComp;
      if (co.width !== undefined || co.height !== undefined) {
        const layout = diagram.nodeLayouts[co.id];
        if (layout) {
          if (co.width !== undefined && layout.width === undefined) layout.width = co.width;
          if (co.height !== undefined && layout.height === undefined) layout.height = co.height;
        }
        delete co.width;
        delete co.height;
      }
    });
  });
  return state;
}

function migrateFlowsToGraph(state: DiagramStore): DiagramStore {
  Object.values(state.diagrams ?? {}).forEach((d) => {
    const diagram = d as Diagram;
    if (diagram.snapshot?.flows) {
      for (const flowId of Object.keys(diagram.snapshot.flows)) {
        diagram.snapshot.flows[flowId] = migrateFlow(diagram.snapshot.flows[flowId]);
      }
    }
  });
  return state;
}

function migrateAddIconLibrary(state: Partial<DiagramStore>): void {
  const touchSnapshot = (snapshot: Diagram["snapshot"] | undefined): void => {
    if (!snapshot) return;
    if (!snapshot.iconLibrary) {
      snapshot.iconLibrary = {};
    }
    for (const component of Object.values(snapshot.components ?? {})) {
      if (!("customIconId" in component)) {
        (component as Component).customIconId = undefined;
      }
    }
  };

  for (const diagram of Object.values(state.diagrams ?? {})) {
    touchSnapshot((diagram as Diagram).snapshot);
  }
}

function migrateAddEdgeLayouts(state: Partial<DiagramStore>): void {
  for (const diagram of Object.values(state.diagrams ?? {})) {
    const diagramRecord = diagram as Diagram;
    diagramRecord.edgeLayouts ??= {};
  }
}

function migrateEdgeLayoutsFromArray(state: Partial<DiagramStore>): void {
  for (const diagram of Object.values(state.diagrams ?? {})) {
    const d = diagram as Diagram & { edgeLayouts: unknown };
    if (Array.isArray(d.edgeLayouts)) {
      const arr = d.edgeLayouts as Array<{
        connectionId: string;
        waypoints: Point[];
        labelOffset?: number;
      }>;
      (d as Diagram).edgeLayouts = Object.fromEntries(
        arr.map(({ connectionId, waypoints, labelOffset }) => [
          connectionId,
          { waypoints, ...(labelOffset !== undefined ? { labelOffset } : {}) },
        ]),
      );
    } else if (!d.edgeLayouts || typeof d.edgeLayouts !== "object") {
      (d as Diagram).edgeLayouts = {};
    }
  }
}

/**
 * Convert the legacy `edgeLayouts[*].waypoints: Point[]` shape into the
 * control-point model `points: EdgeControlPoint[]` (stable ids). Idempotent:
 * entries already using `points`, or with no waypoints, are left untouched.
 */
export function migrateEdgeWaypointsToPoints(state: Partial<DiagramStore>): void {
  for (const diagram of Object.values(state.diagrams ?? {})) {
    const edgeLayouts = (diagram as Diagram).edgeLayouts;
    if (!edgeLayouts || typeof edgeLayouts !== "object") continue;
    for (const layout of Object.values(edgeLayouts)) {
      const legacy = layout as { waypoints?: Point[]; points?: EdgeControlPoint[] };
      if (legacy.points) {
        delete legacy.waypoints;
        continue;
      }
      if (Array.isArray(legacy.waypoints)) {
        legacy.points = legacy.waypoints.map((wp) => ({
          id: generateId("cp"),
          x: wp.x,
          y: wp.y,
        }));
        delete legacy.waypoints;
      }
    }
  }
}

function migrateFlowNodeTypeToProcessos(state: Partial<DiagramStore>): void {
  const migrateComponents = (components: Record<string, Component> | undefined): void => {
    if (!components) return;
    for (const comp of Object.values(components)) {
      const record = comp as { type: string };
      if (record.type === "flow-node") {
        record.type = "processos";
      }
    }
  };

  for (const diagram of Object.values(state.diagrams ?? {})) {
    const d = diagram as Diagram;
    migrateComponents(d.snapshot?.components);
    for (const scene of Object.values(d.versions ?? {})) {
      migrateComponents(scene.addedComponents);
    }
  }
}

/** Schema v7: rename the component type `"processos"` → `"process-node"`.
 * The legacy `"flow-node"` was already migrated to `"processos"` in v6; this
 * migration supersedes that name with the canonical English one and also
 * catches any workspace that still has `"flow-node"` directly. */
function migrateProcessNodeTypeToProcessNode(state: Partial<DiagramStore>): void {
  const migrateComponents = (components: Record<string, Component> | undefined): void => {
    if (!components) return;
    for (const comp of Object.values(components)) {
      const record = comp as { type: string };
      if (record.type === "processos" || record.type === "flow-node") {
        record.type = "process-node";
      }
    }
  };

  for (const diagram of Object.values(state.diagrams ?? {})) {
    const d = diagram as Diagram;
    migrateComponents(d.snapshot?.components);
    for (const scene of Object.values(d.versions ?? {})) {
      migrateComponents(scene.addedComponents);
    }
  }
}

/** Copy a legacy services dictionary onto `state.services` when empty, then
 * drop the legacy key. Shared by the v8 (`serviceRegistry`) and v14
 * (`serviceCatalog`) renames. */
function adoptLegacyServicesKey(
  state: Record<string, unknown>,
  legacyKey: "serviceRegistry" | "serviceCatalog",
): void {
  const legacy = state[legacyKey];
  if (legacy && typeof legacy === "object" && !Array.isArray(legacy)) {
    const existing = state.services as Record<string, unknown> | undefined;
    const existingIsEmpty = !existing || Object.keys(existing).length === 0;
    if (existingIsEmpty) {
      state.services = legacy as Record<string, unknown>;
    }
  }
  delete state[legacyKey];
}

/** Schema v8: `serviceRegistry` → `services` (via the intermediate name
 * `serviceCatalog` on disk for workspaces that never hit v14). Always drops
 * the legacy key. */
function migrateServiceRegistryToServices(state: Record<string, unknown>): void {
  adoptLegacyServicesKey(state, "serviceRegistry");
}

/** Schema v14: `serviceCatalog` → `services`. Idempotent; always drops the
 * legacy key. Runs after the v8 migration so a workspace that still has
 * only `serviceRegistry` lands on `services` in one pass. */
function migrateServiceCatalogToServices(state: Record<string, unknown>): void {
  adoptLegacyServicesKey(state, "serviceCatalog");
}

/** Schema v15: `scenes` / `activeSceneId` / `compareSceneId` →
 * `versions` / `activeVersionId` / `compareVersionId` on every diagram.
 * Idempotent; always drops the legacy keys. */
function migrateDiagramScenesToVersions(diagram: Record<string, unknown>): void {
  const legacyScenes = diagram.scenes;
  if (legacyScenes && typeof legacyScenes === "object" && !Array.isArray(legacyScenes)) {
    const existing = diagram.versions as Record<string, unknown> | undefined;
    const existingIsEmpty = !existing || Object.keys(existing).length === 0;
    if (existingIsEmpty) {
      diagram.versions = legacyScenes;
    }
  }
  delete diagram.scenes;

  if ("activeSceneId" in diagram) {
    if (diagram.activeVersionId === undefined) {
      diagram.activeVersionId = diagram.activeSceneId;
    }
    delete diagram.activeSceneId;
  }
  if ("compareSceneId" in diagram) {
    if (diagram.compareVersionId === undefined) {
      diagram.compareVersionId = diagram.compareSceneId;
    }
    delete diagram.compareSceneId;
  }
}

function migrateScenesToVersions(state: Partial<DiagramStore>): void {
  for (const diagram of Object.values(state.diagrams ?? {})) {
    migrateDiagramScenesToVersions(diagram as unknown as Record<string, unknown>);
  }
}

/** Schema v10: rename `ExternalElementComponent.linkedDiagramId` to
 * `referenceDiagramId`. The two fields had the same name but different
 * semantics: drill-down (BaseComponent.linkedDiagramId, the C4 contract)
 * and cross-diagram reference (ExternalElementComponent). Only the
 * second is renamed. The migration is idempotent. */
function migrateExternalElementLinkedDiagramId(state: Partial<DiagramStore>): void {
  const migrate = (components: Record<string, Component> | undefined): void => {
    if (!components) return;
    for (const comp of Object.values(components)) {
      if (comp.type !== "external-element") continue;
      const ext = comp as unknown as Record<string, unknown>;
      if (typeof ext.linkedDiagramId === "string" && ext.referenceDiagramId === undefined) {
        ext.referenceDiagramId = ext.linkedDiagramId;
      }
      delete ext.linkedDiagramId;
    }
  };
  for (const diagram of Object.values(state.diagrams ?? {})) {
    const d = diagram as Diagram;
    migrate(d.snapshot?.components);
    for (const scene of Object.values(d.versions ?? {})) {
      migrate(scene.addedComponents);
    }
  }
}

/**
 * Schema v16: intent becomes interaction × kind, `reverse` becomes a swapped connection, the
 * transport preset folds into interaction and technology. Runs on the base snapshot and on every
 * version's additions; see `migrateConnectionSemantics`.
 */
function migrateConnectionSemanticsV16(state: Partial<DiagramStore>): void {
  for (const diagram of Object.values(state.diagrams ?? {})) {
    const d = diagram as Diagram;
    if (!d.snapshot) continue;
    migrateConnectionsSemantics({
      components: d.snapshot.components ?? {},
      connections: d.snapshot.connections ?? {},
      edgeLayouts: d.edgeLayouts,
    });
    for (const scene of Object.values(d.versions ?? {})) {
      migrateConnectionsSemantics({
        components: { ...(d.snapshot.components ?? {}), ...(scene.addedComponents ?? {}) },
        connections: scene.addedConnections ?? {},
        edgeLayouts: d.edgeLayouts,
      });
    }
  }
}

/**
 * Schema v17: code-level (C4 Level 4) elements. A `code-element` always carries `codeKind` and a
 * `members` list; one that arrives without them (a hand-edited or imported file) gets a class with
 * no members, so the renderer and the export never meet a missing list. Idempotent.
 */
export function migrateCodeElementsV17(state: Partial<DiagramStore>): void {
  const migrate = (components: Record<string, Component> | undefined): void => {
    if (!components) return;
    for (const comp of Object.values(components)) {
      if (comp.type !== "code-element") continue;
      const code = comp as { codeKind?: unknown; members?: unknown };
      if (!CODE_ELEMENT_KINDS.some((kind) => kind === code.codeKind)) code.codeKind = "class";
      if (!Array.isArray(code.members)) code.members = [];
    }
  };
  for (const diagram of Object.values(state.diagrams ?? {})) {
    const d = diagram as Diagram;
    migrate(d.snapshot?.components);
    for (const scene of Object.values(d.versions ?? {})) {
      migrate(scene.addedComponents);
    }
  }
}

/** Schema v11: unify `Component.registryServiceId` into `serviceId`.
 * The two fields carried the same intent; the legacy field was used
 * by the custom-component template instancing path and by plugin
 * snapshots, but it caused `linkComponentToService` to silently miss
 * the link. The migration copies any `registryServiceId` value to
 * `serviceId` (if `serviceId` is empty) and deletes the old field.
 * Idempotent: an already-v11 state has no `registryServiceId`. */
function migrateUnifyRegistryServiceId(state: Partial<DiagramStore>): void {
  const migrate = (components: Record<string, Component> | undefined): void => {
    if (!components) return;
    for (const comp of Object.values(components)) {
      const ext = comp as unknown as Record<string, unknown>;
      const legacy = ext.registryServiceId;
      if (typeof legacy === "string" && legacy.length > 0) {
        if (ext.serviceId === undefined || ext.serviceId === "") {
          ext.serviceId = legacy;
        }
      }
      delete ext.registryServiceId;
    }
  };
  for (const diagram of Object.values(state.diagrams ?? {})) {
    const d = diagram as Diagram;
    migrate(d.snapshot?.components);
    for (const scene of Object.values(d.versions ?? {})) {
      migrate(scene.addedComponents);
    }
  }
}

/**
 * Schema v13: unify `awsService` / `gcpService` / `azureService` into
 * `cloudServiceId`.
 *
 * Not `serviceId` — that name already means the business service catalog
 * (v11). F6a documented the collision; F6b picks a distinct field.
 *
 * Idempotent: an already-v13 state has no legacy cloud fields.
 */
export function migrateUnifyCloudServiceId(state: Partial<DiagramStore>): void {
  const migrate = (components: Record<string, Component> | undefined): void => {
    if (!components) return;
    for (const comp of Object.values(components)) {
      const ext = comp as unknown as Record<string, unknown>;
      const legacy =
        nonEmptyString(ext.awsService) ??
        nonEmptyString(ext.gcpService) ??
        nonEmptyString(ext.azureService);
      if (legacy !== undefined) {
        if (ext.cloudServiceId === undefined || ext.cloudServiceId === "") {
          ext.cloudServiceId = legacy;
        }
      }
      delete ext.awsService;
      delete ext.gcpService;
      delete ext.azureService;
    }
  };
  for (const diagram of Object.values(state.diagrams ?? {})) {
    const d = diagram as Diagram;
    migrate(d.snapshot?.components);
    for (const scene of Object.values(d.versions ?? {})) {
      migrate(scene.addedComponents);
    }
  }
}

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/** Schema v12: drop `Diagram.folderId` values that point at a folder the workspace does
 * not have. An imported diagram carries the `folderId` of the workspace it was exported
 * from; pointing at a folder that does not exist makes it invisible, because the dashboard
 * and the diagram sidebar both list diagrams by exact `folderId` match, so it shows up
 * neither at the root nor inside any folder. Idempotent. */
function migrateReparentOrphanDiagrams(state: Partial<DiagramStore>): void {
  if (!state.diagrams) return;
  state.diagrams = reparentOrphanDiagrams(state.diagrams, state.folders ?? {});
}

function migrateAddDiagramDescription(state: Partial<DiagramStore>): void {
  for (const diagram of Object.values(state.diagrams ?? {})) {
    const diagramRecord = diagram as Diagram;
    diagramRecord.description ??= undefined;
  }
}

function migrateAddUserTemplates(state: Partial<DiagramStore>): void {
  state.userTemplates ??= {};
}

function migrateIconDefinitionToSource(state: Partial<DiagramStore>): void {
  const migrateLibrary = (library: Record<string, IconDefinition> | undefined): void => {
    if (!library) return;
    for (const [id, icon] of Object.entries(library)) {
      const entry = icon as unknown as Record<string, unknown>;
      if (
        typeof entry.svgContent === "string" &&
        entry.svgContent.length > 0 &&
        !("source" in entry)
      ) {
        const svgContent = entry.svgContent as string;
        library[id] = {
          id: typeof entry.id === "string" && entry.id.length > 0 ? entry.id : id,
          name: typeof entry.name === "string" ? entry.name : id,
          createdAt:
            typeof entry.createdAt === "number" && Number.isFinite(entry.createdAt)
              ? entry.createdAt
              : Date.now(),
          usageCount:
            typeof entry.usageCount === "number" &&
            entry.usageCount >= 0 &&
            Number.isFinite(entry.usageCount)
              ? entry.usageCount
              : 0,
          source: { kind: "svg", svgContent },
        };
      }
    }
  };

  for (const diagram of Object.values(state.diagrams ?? {})) {
    migrateLibrary((diagram as Diagram)?.snapshot?.iconLibrary);
  }
}

function hasEmbeddedIconLibraryInDiagrams(state: DiagramStore): boolean {
  for (const diagram of Object.values(state.diagrams ?? {})) {
    const library = (diagram as Diagram).snapshot?.iconLibrary;
    if (library && Object.keys(library).length > 0) return true;
  }
  return false;
}

function migrateIconLibraryToGlobalStore(state: DiagramStore): void {
  try {
    const migrateSnapshot = (snapshot: Diagram["snapshot"] | undefined): void => {
      if (!snapshot) {
        return;
      }
      const library = snapshot.iconLibrary;
      if (!library || Object.keys(library).length === 0) {
        return;
      }
      const globalIcons = useIconStore.getState().icons;
      for (const [iconId, icon] of Object.entries(library)) {
        if (!globalIcons[iconId]) {
          useIconStore.getState().addIcon(icon);
        }
      }
      snapshot.iconLibrary = {};
    };

    for (const diagram of Object.values(state.diagrams ?? {})) {
      migrateSnapshot((diagram as Diagram).snapshot);
    }
  } catch (err) {
    console.warn("[persist.config] Failed to migrate snapshot:", err);
  }
}

export function mergePersistedState(
  persistedState: unknown,
  currentState: DiagramStore,
): DiagramStore {
  const state = {
    ...currentState,
    ...(persistedState ? (persistedState as Partial<DiagramStore>) : {}),
  } as DiagramStore;

  state.clipboard = currentState.clipboard ?? null;
  state.past = [];
  state.future = [];
  state._lastUndoRedoAt = 0;
  state._lastUndoRedoTimestamp = 0;
  state._lastLayoutWriteAt = 0;
  state._lastRemoteWriteAt = 0;
  state._flowSession = null;
  state._flowSewNotices = null;
  state._sharedRefNotice = null;

  // Nothing stored: the state is this build's own initial state and needs no
  // migration. The migrators mutate in place, and with IndexedDB a `set()` may
  // have run (and Immer frozen that state) before the read resolved.
  if (!persistedState) return state;

  if (!state.services) state.services = {};
  if (!state.folders) state.folders = {};
  migrateAddUserTemplates(state);

  // v15 must run before migrators that walk diagram.versions.
  migrateScenesToVersions(state);

  let next = state;
  next = migrateServiceSources(next);
  next = migrateDiagramCreatedAt(next);
  next = migrateNodeLayoutsFromArray(next);
  next = migrateConnectionStyles(next);
  next = migrateComponentDimensions(next);
  next = migrateFlowsToGraph(next);
  migrateEdgeLayoutsFromArray(next);
  migrateAddIconLibrary(next);
  migrateIconDefinitionToSource(next);
  migrateAddEdgeLayouts(next);
  migrateEdgeWaypointsToPoints(next);
  migrateAddDiagramDescription(next);
  migrateFlowNodeTypeToProcessos(next);
  migrateProcessNodeTypeToProcessNode(next);
  migrateServiceRegistryToServices(next as unknown as Record<string, unknown>);
  migrateServiceCatalogToServices(next as unknown as Record<string, unknown>);
  migrateExternalElementLinkedDiagramId(next);
  migrateConnectionSemanticsV16(next);
  migrateCodeElementsV17(next);
  migrateUnifyRegistryServiceId(next);
  migrateUnifyCloudServiceId(next);
  migrateReparentOrphanDiagrams(next);
  if (hasEmbeddedIconLibraryInDiagrams(next)) {
    migrateIconLibraryToGlobalStore(next);
  }

  return next;
}

/**
 * The tracking port, plus a write whose value is produced only when it is
 * flushed. Zustand's persist hands the store state over on every `set()`;
 * serialising it there (what `createJSONStorage` does) stringified the whole
 * workspace once per store write, although the I/O below is debounced and only
 * the last value is ever written.
 */
export interface DiagramPersistPort extends IStoragePort {
  setItemDeferred(name: string, serialize: () => string): void;
}

/**
 * A workspace write failed. "Full" when the error says so — or, for a write that failed without
 * saying why (an IndexedDB transaction aborted with no error, as Safari does), when the origin is
 * at its quota.
 */
function reportWorkspaceWriteFailure(error: unknown): void {
  const saveStatus = useSaveStatusStore.getState();
  if (isQuotaExceededError(error)) saveStatus._setStorageCritical();
  saveStatus._setError();
  if (isQuotaExceededError(error)) return;
  void isOriginStorageFull().then((full) => {
    if (full) useSaveStatusStore.getState()._setStorageCritical();
  });
}

export function wrapIStoragePortWithDiagramPersistTracking(
  storage: IStoragePort,
): DiagramPersistPort {
  let persistDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingPersist: { name: string; serialize: () => string } | null = null;
  /**
   * Whether the stored workspace has been read. zustand's persist writes on
   * every `set()`, hydrated or not; a write before the read would replace the
   * stored workspace with the one in memory, still empty. Until the read
   * resolves those writes are dropped (the hydrated state replaces them
   * anyway); after a failed read they are refused and reported.
   */
  let workspaceRead: "pending" | "done" | "failed" = "pending";

  const flushPersist = async (): Promise<void> => {
    persistDebounceTimer = null;
    if (!pendingPersist) return;
    const { name, serialize } = pendingPersist;
    pendingPersist = null;
    try {
      await storage.setItem(name, serialize());
      if (name !== PERSIST_KEY) return;
      useSaveStatusStore.getState()._setSaved();
      if (isBrowserWorkspaceStorage(storage) && storage.paused) return;
      recordLocalStorageDiagramSyncSuccess();
    } catch (err: unknown) {
      if (name !== PERSIST_KEY) return;
      reportWorkspaceWriteFailure(err);
    }
  };

  const schedulePersist = (name: string, serialize: () => string, force = false): void => {
    if (name === PERSIST_KEY && workspaceRead !== "done") {
      if (workspaceRead === "failed") useSaveStatusStore.getState()._setError();
      return;
    }
    if (name === PERSIST_KEY) {
      useSaveStatusStore.getState()._setSaving();
    }
    pendingPersist = { name, serialize };

    // Force flush: cancel debounce and write immediately
    if (force) {
      if (persistDebounceTimer !== null) {
        clearTimeout(persistDebounceTimer);
        persistDebounceTimer = null;
      }
      void flushPersist();
      return;
    }

    if (persistDebounceTimer !== null) {
      clearTimeout(persistDebounceTimer);
    }
    persistDebounceTimer = setTimeout(() => {
      void flushPersist();
    }, PERSIST_DEBOUNCE_MS);
  };

  if (typeof window !== "undefined") {
    /**
     * The last chance to write. `beforeunload` does not fire on mobile Safari
     * when the tab is swiped away or backgrounded out of memory, and
     * `visibilitychange` alone can be too late on desktop unload, so all three
     * are wired: whichever arrives first drains the pending write and the
     * others then find nothing to do.
     */
    const flushOnLeave = () => {
      if (persistDebounceTimer !== null) {
        clearTimeout(persistDebounceTimer);
        persistDebounceTimer = null;
      }
      if (!pendingPersist || pendingPersist.name !== PERSIST_KEY) return;
      const { name, serialize } = pendingPersist;
      pendingPersist = null;
      try {
        const value = serialize();
        if (storage instanceof WorkspaceStorage) {
          // IndexedDB has no synchronous write: a best-effort put plus a
          // synchronous rescue the next start adopts (workspaceRescue.ts).
          if (!storage.writeOnLeave(name, value)) return;
          recordLocalStorageDiagramSyncSuccess();
          useSaveStatusStore.getState()._setSaved();
        } else if (storage instanceof LocalStorageAdapter) {
          storage.setItemSync(name, value);
          if (storage.paused) return;
          recordLocalStorageDiagramSyncSuccess();
          useSaveStatusStore.getState()._setSaved();
        } else {
          void storage
            .setItem(name, value)
            .then(() => {
              recordLocalStorageDiagramSyncSuccess();
              useSaveStatusStore.getState()._setSaved();
            })
            .catch(reportWorkspaceWriteFailure);
        }
      } catch (err: unknown) {
        reportWorkspaceWriteFailure(err);
      }
    };
    window.addEventListener("beforeunload", flushOnLeave);
    window.addEventListener("pagehide", flushOnLeave);
  }

  // Flush on visibility change (mobile: tab close/minimize)
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "hidden") return;
      if (persistDebounceTimer !== null) {
        clearTimeout(persistDebounceTimer);
        persistDebounceTimer = null;
      }
      if (!pendingPersist || pendingPersist.name !== PERSIST_KEY) return;
      const { name, serialize } = pendingPersist;
      pendingPersist = null;
      let value: string;
      try {
        value = serialize();
      } catch {
        useSaveStatusStore.getState()._setError();
        return;
      }
      // A hidden tab may be killed without another event (mobile): with IndexedDB the write goes
      // through the synchronous rescue first, so the next start still has this edit.
      const write =
        storage instanceof WorkspaceStorage
          ? storage.writeOnHide(name, value)
          : storage.setItem(name, value);
      void write
        .then(() => {
          useSaveStatusStore.getState()._setSaved();
          recordLocalStorageDiagramSyncSuccess();
        })
        .catch(reportWorkspaceWriteFailure);
    });
  }

  return {
    getItem: async (key) => {
      if (key !== PERSIST_KEY) return storage.getItem(key);
      try {
        const value = await storage.getItem(key);
        workspaceRead = "done";
        return value;
      } catch (error) {
        if (workspaceRead !== "done") workspaceRead = "failed";
        throw error;
      }
    },
    setItem: async (name, value) => {
      if (name !== PERSIST_KEY) {
        await storage.setItem(name, value);
        return;
      }
      schedulePersist(name, () => value);
    },
    setItemDeferred: (name, serialize) => {
      if (name !== PERSIST_KEY) {
        void storage.setItem(name, serialize());
        return;
      }
      schedulePersist(name, serialize);
    },
    removeItem: async (key) => {
      if (key === PERSIST_KEY) {
        if (persistDebounceTimer !== null) {
          clearTimeout(persistDebounceTimer);
          persistDebounceTimer = null;
        }
        pendingPersist = null;
      }
      await storage.removeItem(key);
      if (key === PERSIST_KEY) {
        clearLocalStorageDiagramSyncTimestamp();
      }
    },
    save: (key, data) => storage.save(key, data),
    load: (key) => storage.load(key),
    delete: async (key) => {
      if (key === PERSIST_KEY) {
        if (persistDebounceTimer !== null) {
          clearTimeout(persistDebounceTimer);
          persistDebounceTimer = null;
        }
        pendingPersist = null;
      }
      await storage.delete(key);
      if (key === PERSIST_KEY) {
        clearLocalStorageDiagramSyncTimestamp();
      }
    },
    keys: () => storage.keys(),
    length: () => storage.length(),
  };
}

/**
 * `createJSONStorage` without the eager `JSON.stringify`: the state object is
 * kept and serialised when the debounced write flushes. Holding the reference
 * is safe — Immer state is immutable, so it is the snapshot of that `set()`.
 */
export function createDeferredJSONStorage<S>(port: DiagramPersistPort): PersistStorage<S> {
  // zustand's persist calls `setItem` on every `set()`, including the ones that
  // touch no persisted field (selection, palette, clipboard). Immer shares
  // untouched branches, so a slice whose fields are all the same references is
  // the slice already handed over: nothing to write and nothing to report as saving.
  let last: S | null = null;
  // Writes before the stored workspace is read are dropped by the port, so they
  // must not count as handed over.
  let read = false;
  const sameSlice = (a: S, b: S): boolean => {
    if (a === b) return true;
    if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
    const ea = Object.entries(a);
    const rb = new Map(Object.entries(b));
    return ea.length === rb.size && ea.every(([k, v]) => rb.has(k) && Object.is(v, rb.get(k)));
  };
  return {
    getItem: async (name) => {
      const raw = await port.getItem(name);
      if (name === PERSIST_KEY) read = true;
      return raw === null ? null : (JSON.parse(raw) as StorageValue<S>);
    },
    setItem: (name, value) => {
      if (name === PERSIST_KEY) {
        if (last !== null && sameSlice(last, value.state)) return;
        if (read) last = value.state;
      }
      port.setItemDeferred(name, () => JSON.stringify(value));
    },
    removeItem: (name) => port.removeItem(name),
  };
}

export function createPersistConfig(
  storage: IStoragePort,
  options: {
    onRehydrated?: (error?: unknown) => void;
    /**
     * What a workspace with nothing stored starts with (the demo seeds). Fetched
     * after the stored read comes back empty and applied by `merge`, which runs on
     * zustand's raw `set`: the seeds are shown, not written, until the user edits.
     */
    loadFreshWorkspace?: () => Promise<FreshWorkspace>;
  } = {},
) {
  const trackedStorage = wrapIStoragePortWithDiagramPersistTracking(storage);
  const SCHEMA_VERSION_EDGE_LAYOUTS_RECORD = 5;
  const SCHEMA_VERSION_EDGE_CONTROL_POINTS = 6;
  const jsonStorage = createDeferredJSONStorage<PersistedDiagramStoreSlice>(trackedStorage);
  const { loadFreshWorkspace } = options;
  let fresh: FreshWorkspace | null = null;
  const persistStorage: typeof jsonStorage = loadFreshWorkspace
    ? {
        ...jsonStorage,
        getItem: async (name) => {
          const stored = await jsonStorage.getItem(name);
          if (stored === null && name === PERSIST_KEY) {
            fresh = await loadFreshWorkspace().catch((error: unknown) => {
              console.error("[Structura] demo workspace could not be loaded", error);
              return null;
            });
          }
          return stored;
        },
      }
    : jsonStorage;
  return {
    name: PERSIST_KEY,
    storage: persistStorage,
    partialize: partializeState,
    merge: (persistedState: unknown, currentState: DiagramStore): DiagramStore => {
      const next = mergePersistedState(persistedState, currentState);
      if (persistedState || !fresh) return next;
      const seeds = fresh;
      fresh = null;
      return { ...next, ...seeds };
    },
    version: PERSIST_SCHEMA_VERSION,
    /** Called once hydration ends, failed or not (zustand's finish listeners skip failures). */
    onRehydrateStorage: () => (_state: unknown, error?: unknown) => options.onRehydrated?.(error),
    migrate: (persistedState: unknown, fromVersion: number) => {
      if (typeof fromVersion !== "number") {
        return persistedState as PersistedDiagramStoreSlice;
      }
      const partial = persistedState as Partial<DiagramStore>;
      if (fromVersion < SCHEMA_VERSION_EDGE_LAYOUTS_RECORD) {
        migrateEdgeLayoutsFromArray(partial);
      }
      if (fromVersion < SCHEMA_VERSION_EDGE_CONTROL_POINTS) {
        migrateEdgeWaypointsToPoints(partial);
      }
      return persistedState as PersistedDiagramStoreSlice;
    },
  };
}
