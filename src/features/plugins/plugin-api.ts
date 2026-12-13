import React from "react";
import type { IStoragePort } from "@/infrastructure/persistence";
import type { NodeTypeDescriptor } from "@/features/canvas/nodes/node-types/types";
import { SPREAD_HANDLES } from "@/features/canvas/nodes/node-types/handle-spec";
import {
  registerDescriptor,
  unregisterDescriptor,
} from "@/features/canvas/nodes/node-types/registry";
// Leaf import (not the @/features/diagram barrel): this module loads at app boot.
import { useDiagramStore } from "@/features/diagram/store/diagram.store";
import type { GraphChanges } from "@/features/diagram/store/slices/generated-graph.slice";
import {
  STRUCTURA_PLUGIN_API_VERSION,
  type DiagramSnapshot,
  type ExporterContribution,
  type ImporterContribution,
  type LanguageContribution,
  type ModalOptions,
  type PanelContribution,
  type PluginCanvas,
  type PluginCanvasSelection,
  type PluginCapability,
  type PluginComponentPatch,
  type PluginDiagramChanges,
  type PluginApplyOptions,
  type PluginDiagramChangesResult,
  type PluginDiagramInput,
  type PluginMoveResult,
  type PluginFolderInput,
  type WorkspaceImporterContribution,
  type PluginFiles,
  type PluginGetDiagramOptions,
  type PluginVersions,
  type PluginManifest,
  type PluginNodeTypeDescriptor,
  type StructuraPluginApi,
  type ToastOptions,
} from "./plugin.types";
import { registerLanguage, unregisterLanguage } from "@/features/languages/registry";
import {
  registerExporterContribution,
  registerImporterContribution,
  registerWorkspaceImporterContribution,
  unregisterExporterContribution,
  unregisterImporterContribution,
  unregisterWorkspaceImporterContribution,
} from "./io-registry";
import { registerPanelContribution, unregisterPanelContribution } from "./panel-registry";
import { createPluginStorage } from "./plugin-storage";
import { PluginElementPackContribution } from "./element-pack-contributions";
import { subscribeDiagramChange } from "./diagram-change-notifier";
import {
  sanitizeComponentPatch,
  toComponentSnapshot,
  toDiagramSnapshot,
  toVersionSnapshot,
} from "./snapshots";
import { onVersionAction } from "./version-actions";
import { overlayRegistry } from "./overlay-registry";
import { toGeneratedGraph } from "./import-graph";
import { PluginCodeEditor } from "./components/PluginCodeEditor";
import { PLUGIN_UI_KIT } from "./ui-kit";
import { pluginLayout } from "./plugin-layout";
import { registerChatContextContribution } from "./chat-context-registry";
import { createPluginFolders } from "@/infrastructure/persistence/pluginFolders";
import { useCanvasSelectionStore } from "@/features/canvas/hooks/useCanvasSelectionStore";
import { interactionOf, resolveKindPolicy } from "@/features/diagram-kinds/policy";

/**
 * A panel's `appliesTo.kinds` as the host can use it: a list of strings. Anything else is dropped,
 * with a warning, and the panel shows everywhere as it did before 1.16.
 */
function withValidKindScope(section: PanelContribution, pluginId: string): PanelContribution {
  const kinds = section.appliesTo?.kinds;
  if (kinds === undefined) return section;
  if (Array.isArray(kinds) && kinds.every((kind) => typeof kind === "string")) return section;
  console.warn(
    `[plugins] ${pluginId}: panel "${section.id}" has an invalid appliesTo.kinds; it shows for every diagram.`,
  );
  const { appliesTo: _appliesTo, ...rest } = section;
  return rest;
}

/** Whether the diagram's kind places its elements, so positions are not written from outside. */
function kindControlsLayout(diagramId: string | null | undefined): boolean {
  const diagram = diagramId ? useDiagramStore.getState().diagrams[diagramId] : undefined;
  return !interactionOf(resolveKindPolicy(diagram)).nodesDraggable;
}
import { useHighlightRequests } from "@/features/canvas/focus/highlightRequests";

/**
 * Everything a plugin registered, tracked by the host so deactivation can bulk-unregister
 * without the plugin handing back tokens (scoped-facade model, RFC D1/D3).
 */
export interface PluginContributionTracker {
  rfTypes: string[];
  /** v1.17 — the plugin's element pack and shapes, re-registered as one pack. */
  elementPack: PluginElementPackContribution | null;
  importerIds: string[];
  /** v1.23 — the plugin's text languages (ADR-0015). */
  languageIds: string[];
  workspaceImporterIds: string[];
  exporterIds: string[];
  panelIds: string[];
  unsubscribers: Array<() => void>;
}

export function createContributionTracker(): PluginContributionTracker {
  return {
    rfTypes: [],
    elementPack: null,
    importerIds: [],
    languageIds: [],
    workspaceImporterIds: [],
    exporterIds: [],
    panelIds: [],
    unsubscribers: [],
  };
}

/** Roll back every tracked contribution; registries end as if the plugin never registered. */
export function rollbackContributions(tracker: PluginContributionTracker): void {
  for (const rfType of tracker.rfTypes) unregisterDescriptor(rfType);
  tracker.elementPack?.unregister();
  for (const id of tracker.importerIds) unregisterImporterContribution(id);
  for (const id of tracker.languageIds) unregisterLanguage(id);
  for (const id of tracker.workspaceImporterIds) unregisterWorkspaceImporterContribution(id);
  for (const id of tracker.exporterIds) unregisterExporterContribution(id);
  for (const id of tracker.panelIds) unregisterPanelContribution(id);
  for (const unsubscribe of tracker.unsubscribers) {
    try {
      unsubscribe();
    } catch (error) {
      console.error("[plugins] unsubscribe threw during rollback:", error);
    }
  }
  tracker.rfTypes = [];
  tracker.elementPack = null;
  tracker.importerIds = [];
  tracker.languageIds = [];
  tracker.workspaceImporterIds = [];
  tracker.exporterIds = [];
  tracker.panelIds = [];
  tracker.unsubscribers = [];
}

function warnUndeclaredCapability(manifest: PluginManifest, capability: PluginCapability): void {
  // Observability now, enforcement later (RFC D2): undeclared use is logged, not blocked.
  if (!manifest.capabilities.includes(capability)) {
    console.warn(
      `[plugins] Plugin "${manifest.id}" uses API requiring undeclared capability "${capability}".`,
    );
  }
}

function assertNamespaced(pluginId: string, field: string, value: string): void {
  if (!value.startsWith(`${pluginId}/`)) {
    throw new Error(
      `[plugins] ${field} "${value}" must be namespaced "${pluginId}/<name>" so it cannot collide with built-ins or other plugins.`,
    );
  }
}

function toInternalDescriptor(descriptor: PluginNodeTypeDescriptor): NodeTypeDescriptor {
  return {
    rfType: descriptor.rfType,
    component: descriptor.component,
    matches: (type) => type === descriptor.componentType,
    zIndex: descriptor.zIndex ?? 1,
    connectable: descriptor.connectable ?? true,
    // A plugin does not declare its handle set: the API hands it `NodeProps`
    // and nothing else, so a plugin node renders whatever its own component
    // renders. The general spec is the only safe assumption.
    handles: SPREAD_HANDLES,
    canHaveParent: descriptor.canHaveParent ?? true,
    canBeParent: descriptor.canBeParent ?? false,
    // Plugins get the stable read-only snapshot, never the internal NodeBuildContext.
    buildData: (comp, ctx) =>
      descriptor.buildData(toComponentSnapshot(comp, ctx.resolvedNodeLayouts[comp.id])),
    defaultSize: descriptor.defaultSize,
    defaultData: descriptor.defaultData,
    draggable: descriptor.draggable,
    selectable: descriptor.selectable,
  };
}

/**
 * Plugin changes as the store applies them. Plugin data is untrusted: adds go through the
 * importer normalization (type policy, parent cycles), updates keep to their whitelist.
 */
function toGraphChanges(changes: PluginDiagramChanges): GraphChanges {
  const diagramExists = (id: string) => useDiagramStore.getState().diagrams[id] !== undefined;
  const strings = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  const optionalString = (value: unknown) => (typeof value === "string" ? value : undefined);
  const graph = toGeneratedGraph(
    {
      components: Array.isArray(changes.add) ? changes.add : [],
      connections: Array.isArray(changes.connect) ? changes.connect : [],
    },
    diagramExists,
  );
  return {
    remove: strings(changes.remove),
    disconnect: strings(changes.disconnect),
    update: (Array.isArray(changes.update) ? changes.update : [])
      .filter((u) => typeof u?.id === "string")
      .map((u) => {
        // Request data: the store writes the field through `cloudServiceIdClearingPatch`.
        const cloudServiceId = optionalString(u.cloudServiceId);
        return {
          id: u.id,
          name: optionalString(u.name),
          description: optionalString(u.description),
          technology: optionalString(u.technology),
          cloudServiceId,
          // "" clears the link; an id that is not a diagram is ignored.
          ...(optionalString(u.linkedDiagramId) !== undefined &&
          (u.linkedDiagramId === "" || diagramExists(u.linkedDiagramId as string))
            ? { linkedDiagramId: u.linkedDiagramId as string }
            : {}),
        };
      }),
    move: (Array.isArray(changes.move) ? changes.move : [])
      .filter((m) => typeof m?.id === "string" && Number.isFinite(m.x) && Number.isFinite(m.y))
      .map(({ id, x, y, width, height }) => ({
        id,
        x,
        y,
        ...(Number.isFinite(width) ? { width } : {}),
        ...(Number.isFinite(height) ? { height } : {}),
      })),
    add: graph.nodes,
    connect: graph.edges,
  };
}

const VERSION_STATUSES: ReadonlySet<string> = new Set([
  "proposed",
  "approved",
  "in-progress",
  "done",
]);

/** The diagram a call targets: `options.diagramId`, else the active one; undefined when absent. */
function targetDiagramId(options?: PluginApplyOptions): string | undefined {
  const state = useDiagramStore.getState();
  const id = typeof options?.diagramId === "string" ? options.diagramId : state.activeDiagramId;
  return id && state.diagrams[id] ? id : undefined;
}

/** `api.versions` for one plugin: what it upserts it owns, and its actions come back to it. */
function scopedVersions(
  manifest: PluginManifest,
  tracker: PluginContributionTracker,
): PluginVersions {
  const read = () => warnUndeclaredCapability(manifest, "diagram:read");
  const write = () => warnUndeclaredCapability(manifest, "diagram:write");
  return {
    list(diagramId) {
      read();
      const id = targetDiagramId({ diagramId });
      const diagram = id ? useDiagramStore.getState().diagrams[id] : undefined;
      if (!diagram) return [];
      return Object.values(diagram.versions ?? {})
        .sort((a, b) => a.createdAt - b.createdAt)
        .map((version) => toVersionSnapshot(diagram, version));
    },
    upsert(input, options) {
      write();
      const diagramId = targetDiagramId(options);
      // Plugin data is untrusted: a Version needs a key and a name.
      if (!diagramId || typeof input?.key !== "string" || input.key === "") return null;
      const diff = input.diff ?? {};
      const status =
        typeof input.status === "string" && VERSION_STATUSES.has(input.status)
          ? input.status
          : undefined;
      const result = useDiagramStore.getState().applyGraphChanges(
        toGraphChanges({
          add: diff.add,
          connect: diff.connect,
          update: diff.modify,
          remove: diff.remove,
          disconnect: diff.disconnect,
          move: diff.move,
        }),
        diagramId,
        {
          key: input.key,
          name: typeof input.name === "string" && input.name.trim() ? input.name : input.key,
          status: status ?? null,
          ownerPluginId: manifest.id,
          reset: true,
        },
      );
      return result.versionId ?? null;
    },
    remove(key, options) {
      write();
      const diagramId = targetDiagramId(options);
      if (diagramId && typeof key === "string") {
        useDiagramStore.getState().removeVersionByKey(diagramId, key);
      }
    },
    setActive(key, options) {
      write();
      const diagramId = targetDiagramId(options);
      if (diagramId && (key === null || typeof key === "string")) {
        useDiagramStore.getState().setActiveVersionByKey(diagramId, key);
      }
    },
    onAction(handler) {
      write();
      return trackUnsubscribe(tracker, onVersionAction(manifest.id, handler));
    },
  };
}

/** Folder access for one plugin; the capability is checked on use, like the others. */
function scopedFiles(manifest: PluginManifest): PluginFiles {
  const folders = createPluginFolders(manifest.id);
  const check = () => warnUndeclaredCapability(manifest, "files:folder");
  return {
    isSupported: () => folders.isSupported(),
    pick: (bindingId) => (check(), folders.pick(String(bindingId))),
    open: (bindingId) => (check(), folders.open(String(bindingId))),
    forget: (bindingId) => (check(), folders.forget(String(bindingId))),
    move: (from, to) => (check(), folders.move(String(from), String(to))),
    isSame: (a, b) => (check(), folders.isSame(String(a), String(b))),
  };
}

/**
 * Tracks an unsubscribe for rollback, and stops tracking it once the plugin calls it: a pane
 * that subscribes on every mount would otherwise grow the list for as long as the plugin runs.
 */
function trackUnsubscribe(tracker: PluginContributionTracker, unsubscribe: () => void) {
  const tracked = () => {
    const i = tracker.unsubscribers.indexOf(tracked);
    if (i !== -1) tracker.unsubscribers.splice(i, 1);
    unsubscribe();
  };
  tracker.unsubscribers.push(tracked);
  return tracked;
}

/** The canvas selection as plugins see it: plain arrays, never the store's own sets. */
function canvasSelection(): PluginCanvasSelection {
  const { selectedNodeIds, selectedEdgeId, selectedEdgeIds } = useCanvasSelectionStore.getState();
  return {
    componentIds: [...selectedNodeIds],
    connectionId: selectedEdgeId,
    connectionIds: [...selectedEdgeIds],
  };
}

function scopedCanvas(manifest: PluginManifest, tracker: PluginContributionTracker): PluginCanvas {
  const check = () => warnUndeclaredCapability(manifest, "diagram:read");
  const ids = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  return {
    getSelection: () => (check(), canvasSelection()),
    onSelectionChange(listener) {
      check();
      return trackUnsubscribe(
        tracker,
        useCanvasSelectionStore.subscribe((state, previous) => {
          if (
            state.selectedNodeIds === previous.selectedNodeIds &&
            state.selectedEdgeId === previous.selectedEdgeId &&
            state.selectedEdgeIds === previous.selectedEdgeIds
          ) {
            return;
          }
          listener(canvasSelection());
        }),
      );
    },
    highlight(target) {
      check();
      useHighlightRequests.getState().requestHighlight({
        componentIds: ids(target?.componentIds),
        connectionIds: ids(target?.connectionIds),
      });
    },
  };
}

/** The per-plugin StructuraPluginApi facade handed to activate() (RFC D4). */
export function createScopedPluginApi(
  manifest: PluginManifest,
  tracker: PluginContributionTracker,
  storagePort?: IStoragePort,
): StructuraPluginApi {
  return {
    apiVersion: STRUCTURA_PLUGIN_API_VERSION,

    registerNodeType(descriptor: PluginNodeTypeDescriptor): void {
      warnUndeclaredCapability(manifest, "canvas:node-types");
      assertNamespaced(manifest.id, "rfType", descriptor.rfType);
      assertNamespaced(manifest.id, "componentType", descriptor.componentType);
      registerDescriptor(toInternalDescriptor(descriptor));
      tracker.rfTypes.push(descriptor.rfType);
    },

    registerElementPack(pack) {
      warnUndeclaredCapability(manifest, "canvas:elements");
      tracker.elementPack ??= new PluginElementPackContribution(manifest);
      tracker.elementPack.registerPack(pack);
    },

    registerShape(shape) {
      warnUndeclaredCapability(manifest, "canvas:elements");
      tracker.elementPack ??= new PluginElementPackContribution(manifest);
      tracker.elementPack.registerShape(shape);
    },

    registerImporter(handler: ImporterContribution): void {
      warnUndeclaredCapability(manifest, "io:importers");
      registerImporterContribution(handler);
      tracker.importerIds.push(handler.id);
    },

    registerLanguage(language: LanguageContribution): void {
      warnUndeclaredCapability(manifest, "languages:register");
      const id = language.id.includes(":") ? language.id : `${manifest.id}:${language.id}`;
      if (!id.startsWith(`${manifest.id}:`)) {
        throw new Error(
          `[plugins] "${manifest.id}" cannot register the language "${language.id}": its id must start with "${manifest.id}:".`,
        );
      }
      registerLanguage({ ...language, id }, { contributed: true });
      tracker.languageIds.push(id);
    },

    registerWorkspaceImporter(handler: WorkspaceImporterContribution): void {
      warnUndeclaredCapability(manifest, "io:importers");
      registerWorkspaceImporterContribution({
        ...handler,
        ownsPanel: (panelId) => tracker.panelIds.includes(panelId),
      });
      tracker.workspaceImporterIds.push(handler.id);
    },

    registerExporter(handler: ExporterContribution): void {
      warnUndeclaredCapability(manifest, "io:exporters");
      registerExporterContribution(handler);
      tracker.exporterIds.push(handler.id);
    },

    registerPanel(section: PanelContribution): void {
      warnUndeclaredCapability(manifest, "ui:panels");
      registerPanelContribution(withValidKindScope(section, manifest.id));
      tracker.panelIds.push(section.id);
    },

    registerChatContext(context) {
      warnUndeclaredCapability(manifest, "llm:context");
      const valid =
        typeof context?.id === "string" &&
        typeof context.appliesTo === "function" &&
        typeof context.systemPrompt === "function" &&
        typeof context.handleReply === "function" &&
        (context.presentation === undefined || typeof context.presentation === "function") &&
        (context.subscribe === undefined || typeof context.subscribe === "function");
      if (!valid)
        throw new Error("[plugins] registerChatContext: id and three functions required.");
      tracker.unsubscribers.push(registerChatContextContribution(context));
    },

    onDiagramChange(callback: (diagramId: string) => void): () => void {
      warnUndeclaredCapability(manifest, "events:diagram");
      return trackUnsubscribe(tracker, subscribeDiagramChange(callback));
    },

    getActiveDiagramId(): string | null {
      warnUndeclaredCapability(manifest, "diagram:read");
      return useDiagramStore.getState().activeDiagramId ?? null;
    },

    getDiagram(diagramId?: string, options?: PluginGetDiagramOptions): DiagramSnapshot | null {
      warnUndeclaredCapability(manifest, "diagram:read");
      const state = useDiagramStore.getState();
      const id = diagramId ?? state.activeDiagramId;
      const diagram = id ? state.diagrams[id] : undefined;
      // Fresh projection per call: plugins can never reach store objects through it. Since
      // 1.14 it is what the canvas shows: the active Version applied, unless the base is asked.
      if (!diagram) return null;
      if (options?.base === true) return toDiagramSnapshot(diagram, { version: "base" });
      if (typeof options?.version === "string") {
        return toDiagramSnapshot(diagram, { version: { key: options.version } });
      }
      return toDiagramSnapshot(diagram, { version: "active" });
    },

    updateComponent(componentId: string, patch: PluginComponentPatch): void {
      warnUndeclaredCapability(manifest, "diagram:write");
      // Same sanctioned path as PluginPanelContext: whitelisted fields, history pushed
      // by the store action, active diagram only.
      useDiagramStore.getState().updateComponent(componentId, sanitizeComponentPatch(patch));
    },

    moveComponents(moves: Array<{ id: string; x: number; y: number }>): PluginMoveResult {
      warnUndeclaredCapability(manifest, "diagram:write");
      // A diagram whose kind places its elements is not moved by hand, by anyone (ADR-0014).
      if (kindControlsLayout(useDiagramStore.getState().activeDiagramId)) {
        return { refused: "kind_controls_layout" };
      }
      const layouts = moves
        .filter(
          (move) =>
            typeof move?.id === "string" && Number.isFinite(move.x) && Number.isFinite(move.y),
        )
        .map((move) => ({ elementId: move.id, x: move.x, y: move.y }));
      if (layouts.length === 0) return {};
      // applyAutoLayout pushes ONE history step for the batch — a single undo reverts
      // the whole rearrangement — and skips unknown element ids itself.
      useDiagramStore.getState().applyAutoLayout(layouts);
      return {};
    },

    createDiagram(input: PluginDiagramInput): string {
      warnUndeclaredCapability(manifest, "diagram:write");
      const name = typeof input?.name === "string" ? input.name.trim() : "";
      if (name === "") throw new Error("[plugins] createDiagram: a name is required.");
      const level =
        typeof input.level === "string" && input.level.trim() !== ""
          ? input.level.trim()
          : "container";
      const description = typeof input.description === "string" ? input.description : undefined;
      const state = useDiagramStore.getState();
      // Since 1.14: in a workspace folder; an id that is not one puts it at the top.
      const folderId =
        typeof input.folderId === "string" && state.folders[input.folderId] ? input.folderId : null;
      // Not opened: the user stays on the diagram they are on (`addDiagram` does not activate).
      return state.addDiagram(name, level, undefined, folderId, description).id;
    },

    createFolder(input: PluginFolderInput): string {
      warnUndeclaredCapability(manifest, "diagram:write");
      const name = typeof input?.name === "string" ? input.name.trim() : "";
      if (name === "") throw new Error("[plugins] createFolder: a name is required.");
      const state = useDiagramStore.getState();
      const parentId =
        typeof input.parentId === "string" && state.folders[input.parentId] ? input.parentId : null;
      return state.addFolder(name, parentId).id;
    },

    applyChanges(
      changes: PluginDiagramChanges,
      options?: PluginApplyOptions,
    ): PluginDiagramChangesResult {
      warnUndeclaredCapability(manifest, "diagram:write");
      const diagramId = typeof options?.diagramId === "string" ? options.diagramId : undefined;
      // Plugin data is untrusted: an id that is not a diagram changes nothing.
      if (diagramId !== undefined && !useDiagramStore.getState().diagrams[diagramId]) {
        return { idsByKey: {}, connectionIds: [] };
      }
      // Since 1.14: into one Version (by key, owned by this plugin), or into the base even while
      // the canvas shows a Version; the active context otherwise.
      const version = options?.version;
      const target =
        options?.base === true
          ? ("base" as const)
          : version && typeof version.key === "string" && version.key !== ""
            ? {
                key: version.key,
                ...(typeof version.name === "string" && version.name.trim()
                  ? { name: version.name }
                  : {}),
                ...(version.status === null ||
                (typeof version.status === "string" && VERSION_STATUSES.has(version.status))
                  ? { status: version.status }
                  : {}),
                ownerPluginId: manifest.id,
              }
            : undefined;
      // A diagram whose kind places its elements takes the structure but not the positions: the
      // kind arranges what was added (ADR-0014).
      const refuseMoves =
        (changes?.move?.length ?? 0) > 0 &&
        kindControlsLayout(diagramId ?? useDiagramStore.getState().activeDiagramId);
      const graphChanges = toGraphChanges(refuseMoves ? { ...changes, move: [] } : changes);
      const result = useDiagramStore.getState().applyGraphChanges(graphChanges, diagramId, target);
      return {
        idsByKey: result.componentIdByExternalId,
        connectionIds: result.connectionIds,
        ...(refuseMoves && { movesRefused: "kind_controls_layout" as const }),
      };
    },

    files: scopedFiles(manifest),

    canvas: scopedCanvas(manifest, tracker),

    versions: scopedVersions(manifest, tracker),

    layout: pluginLayout,

    ui: { ...PLUGIN_UI_KIT, CodeEditor: PluginCodeEditor },

    storage: createPluginStorage(manifest.id, storagePort),

    // Deprecated since API 1.2.0: React is now shared as a host global that plugin bundles
    // bind to as a build-time external (installPluginRuntimeGlobals). Kept for pre-1.2
    // plugins that still read api.dependencies.react.
    dependencies: {
      get react(): typeof React | undefined {
        if (manifest.uses?.includes("react")) {
          return React;
        }
        return undefined;
      },
    },

    overlay: {
      showToast(options: ToastOptions): void {
        warnUndeclaredCapability(manifest, "ui:overlays");
        overlayRegistry.showToast(options);
      },

      openModal(options: ModalOptions): void {
        warnUndeclaredCapability(manifest, "ui:overlays");
        overlayRegistry.openModal(options);
      },
    },
  };
}
