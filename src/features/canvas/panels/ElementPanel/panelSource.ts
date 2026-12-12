import { createContext, useCallback, useContext, useMemo } from "react";
import {
  useActiveDiagram,
  useActiveDiagramId,
  useAllServices,
  useComponent,
  useConnections,
  useDiagramActions,
  useDiagramStore,
  useResolvedComponents,
  useResolvedNodeLayouts,
  type Diagram,
} from "@/features/diagram";
import type { DiagramModel } from "@/features/diagram/model";
import type { Component, Connection, Flow } from "@/features/diagram/model";
import { getCachedCanvasSnapshot } from "@/features/diagram/utils/snapshot-cache";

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
  const stored = useActiveDiagram();
  return source ? source.diagram : stored;
}

export function usePanelDiagramId(): string | null {
  const source = useContext(PanelSourceContext);
  const stored = useActiveDiagramId();
  return source ? source.diagram.id : stored;
}

/** Another diagram by id: a linked one. A source holds only its own diagram. */
export function usePanelDiagramLookup(): (id: string) => DiagramModel | undefined {
  const source = useContext(PanelSourceContext);
  const diagrams = useDiagramStore((s) => s.diagrams);
  return useCallback(
    (id) => (source ? (source.diagram.id === id ? source.diagram : undefined) : diagrams[id]),
    [source, diagrams],
  );
}

export function usePanelComponents(): Readonly<Record<string, Component>> {
  const source = useContext(PanelSourceContext);
  const stored = useResolvedComponents();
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
  const stored = useComponent(id);
  return source ? getCachedCanvasSnapshot(source.diagram).components[id] : stored;
}

export function usePanelConnections(): Readonly<Record<string, Connection>> {
  const source = useContext(PanelSourceContext);
  const stored = useConnections();
  return source ? getCachedCanvasSnapshot(source.diagram).connections : stored;
}

export function usePanelFlows(): readonly Flow[] {
  const source = useContext(PanelSourceContext);
  const storedFlows = useDiagramStore((s) =>
    s.activeDiagramId ? s.diagrams[s.activeDiagramId]?.snapshot.flows : undefined,
  );
  const flows = source ? source.diagram.snapshot.flows : storedFlows;
  return useMemo(() => (flows ? Object.values(flows) : NO_FLOWS), [flows]);
}

/** Where each node sits, resolved for the version being shown. */
export function usePanelNodeLayouts() {
  const source = useContext(PanelSourceContext);
  const stored = useResolvedNodeLayouts();
  return source ? getCachedCanvasSnapshot(source.diagram).nodeLayouts : stored;
}

/** The workspace's services; a source has none (its catalog names them), so none to pick from. */
export function usePanelServices() {
  const source = useContext(PanelSourceContext);
  const stored = useAllServices();
  return useMemo(() => (source ? [] : stored), [source, stored]);
}

type DiagramActions = ReturnType<typeof useDiagramActions>;

/** Every action does nothing: the second barrier behind the controls a read-only panel hides. */
function inertActions(actions: DiagramActions): DiagramActions {
  const noop = () => undefined;
  const inert: Record<string, unknown> = {};
  for (const key of Object.keys(actions)) inert[key] = noop;
  return Object.freeze(inert) as DiagramActions;
}

export function usePanelActions(): DiagramActions {
  const readOnly = useReadOnlyPanel();
  const actions = useDiagramActions();
  return useMemo(() => (readOnly ? inertActions(actions) : actions), [readOnly, actions]);
}
