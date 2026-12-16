import { createContext, useCallback, useContext, useMemo } from "react";
import type { Diagram, DiagramModel, Component, Connection, Flow } from "@/features/diagram/model";
import type { ServiceDefinition } from "@/features/diagram/model";
import type { useDiagramActions } from "@/features/diagram/store";
import { getCachedCanvasSnapshot } from "@/features/diagram/utils/snapshot-cache";

type DiagramActions = ReturnType<typeof useDiagramActions>;
type NodeLayouts = ReturnType<typeof getCachedCanvasSnapshot>["nodeLayouts"];

/**
 * What the editor's panels read from the workspace store, as hooks the host provides (ADR-0020). The
 * read-only viewer is handed its diagram by a `PanelSource` and holds no store, so the default
 * bindings are empty, and the editor's (`EditorPanelStore`) read the store as the panels always did.
 * Each hook is called once per panel and is the same function for the life of its provider.
 */
export interface PanelStoreBindings {
  useActiveDiagram: () => DiagramModel | null;
  useActiveDiagramId: () => string | null;
  useDiagrams: () => Readonly<Record<string, DiagramModel>>;
  useResolvedComponents: () => Readonly<Record<string, Component>>;
  useComponent: (id: string) => Component | undefined;
  useConnections: () => Readonly<Record<string, Connection>>;
  useActiveFlows: () => Readonly<Record<string, Flow>> | undefined;
  useResolvedNodeLayouts: () => NodeLayouts;
  useAllServices: () => readonly ServiceDefinition[];
  useActions: () => DiagramActions;
}

const NO_COMPONENTS: Readonly<Record<string, Component>> = Object.freeze({});
const NO_CONNECTIONS: Readonly<Record<string, Connection>> = Object.freeze({});
const NO_DIAGRAMS: Readonly<Record<string, DiagramModel>> = Object.freeze({});
const NO_LAYOUTS: NodeLayouts = Object.freeze({});
const NO_SERVICES: readonly ServiceDefinition[] = Object.freeze([]);

/** Any action asked of nothing does nothing, whatever its name: the viewer's second barrier. */
const NO_ACTIONS: DiagramActions = new Proxy(Object.freeze({}), {
  get: () => () => undefined,
}) as DiagramActions;

const NO_STORE: PanelStoreBindings = {
  useActiveDiagram: () => null,
  useActiveDiagramId: () => null,
  useDiagrams: () => NO_DIAGRAMS,
  useResolvedComponents: () => NO_COMPONENTS,
  useComponent: () => undefined,
  useConnections: () => NO_CONNECTIONS,
  useActiveFlows: () => undefined,
  useResolvedNodeLayouts: () => NO_LAYOUTS,
  useAllServices: () => NO_SERVICES,
  useActions: () => NO_ACTIONS,
};

export const PanelStoreContext = createContext<PanelStoreBindings>(NO_STORE);

const usePanelStore = (): PanelStoreBindings => useContext(PanelStoreContext);

/**
 * Where the panels read the diagram from.
 *
 * The editor's panels read the workspace store. The viewer is handed a diagram that is not in the
 * store (a share link, a file, an embed), and shows it read-only. A provider swaps the source;
 * with none, every hook below falls back to the store, so the editor behaves as it always did.
 *
 * This is the only place under `panels/` that may touch the store directly.
 */
export interface PanelSource {
  diagram: Diagram;
  readOnly: boolean;
}

export const PanelSourceContext = createContext<PanelSource | null>(null);

const NO_FLOWS: readonly Flow[] = Object.freeze([]);

/** True inside a read-only source: the panels show values and offer no way to change them. */
export function useReadOnlyPanel(): boolean {
  return useContext(PanelSourceContext)?.readOnly ?? false;
}

/** The diagram the panels show (the active one in the editor). */
export function usePanelDiagram(): DiagramModel | null {
  const source = useContext(PanelSourceContext);
  const stored = usePanelStore().useActiveDiagram();
  return source ? source.diagram : stored;
}

export function usePanelDiagramId(): string | null {
  const source = useContext(PanelSourceContext);
  const stored = usePanelStore().useActiveDiagramId();
  return source ? source.diagram.id : stored;
}

/** Another diagram by id: a linked one. A source holds only its own diagram. */
export function usePanelDiagramLookup(): (id: string) => DiagramModel | undefined {
  const source = useContext(PanelSourceContext);
  const diagrams = usePanelStore().useDiagrams();
  return useCallback(
    (id) => (source ? (source.diagram.id === id ? source.diagram : undefined) : diagrams[id]),
    [source, diagrams],
  );
}

export function usePanelComponents(): Readonly<Record<string, Component>> {
  const source = useContext(PanelSourceContext);
  const stored = usePanelStore().useResolvedComponents();
  return useMemo(
    () => (source ? getCachedCanvasSnapshot(source.diagram).components : stored),
    [source, stored],
  );
}

export function usePanelAllComponents(): Component[] {
  const components = usePanelComponents();
  return useMemo(() => Object.values(components), [components]);
}

export function usePanelComponent(id: string): Component | undefined {
  const source = useContext(PanelSourceContext);
  const stored = usePanelStore().useComponent(id);
  return source ? getCachedCanvasSnapshot(source.diagram).components[id] : stored;
}

export function usePanelConnections(): Readonly<Record<string, Connection>> {
  const source = useContext(PanelSourceContext);
  const stored = usePanelStore().useConnections();
  return source ? getCachedCanvasSnapshot(source.diagram).connections : stored;
}

export function usePanelFlows(): readonly Flow[] {
  const source = useContext(PanelSourceContext);
  const storedFlows = usePanelStore().useActiveFlows();
  const flows = source ? source.diagram.snapshot.flows : storedFlows;
  return useMemo(() => (flows ? Object.values(flows) : NO_FLOWS), [flows]);
}

/** Where each node sits, resolved for the version being shown. */
export function usePanelNodeLayouts() {
  const source = useContext(PanelSourceContext);
  const stored = usePanelStore().useResolvedNodeLayouts();
  return source ? getCachedCanvasSnapshot(source.diagram).nodeLayouts : stored;
}

/** The workspace's services; a source has none (its catalog names them), so none to pick from. */
export function usePanelServices(): readonly ServiceDefinition[] {
  const source = useContext(PanelSourceContext);
  const stored = usePanelStore().useAllServices();
  return useMemo(() => (source ? NO_SERVICES : stored), [source, stored]);
}

export function usePanelActions(): DiagramActions {
  const readOnly = useReadOnlyPanel();
  const actions = usePanelStore().useActions();
  // Read-only: every action does nothing, the second barrier behind the controls a read-only panel
  // hides.
  return readOnly ? NO_ACTIONS : actions;
}
