import type { Diagram, Folder } from "@/features/diagram";
import { buildComponentDiagram } from "./component";
import { buildContainerDiagram } from "./container";
import { buildContextDiagram } from "./context";
import { buildDeploymentDiagram } from "./deployment";
import { buildFolders } from "./folders";
import { SEED_SF_LAID_OUT } from "./layouts.generated";

/**
 * Overlays the generated arrangement on a built diagram: boxes, ELK's handle order and the
 * corridors for the connections that still exist. Without a slice (the generator booting
 * before its first run) the builder's placeholder boxes are kept.
 */
export function withGeneratedLayout(diagram: Diagram): Diagram {
  const slice = SEED_SF_LAID_OUT[diagram.id];
  if (!slice) return diagram;

  const components = { ...diagram.snapshot.components };
  for (const [id, order] of Object.entries(slice.handleOrder)) {
    const component = components[id];
    if (!component) continue;
    components[id] = {
      ...component,
      handleOrder: { outgoing: order.outgoing, incoming: order.incoming },
    };
  }

  const nodeLayouts: Diagram["nodeLayouts"] = {};
  for (const id of Object.keys(components)) {
    nodeLayouts[id] = slice.nodeLayouts[id] ?? diagram.nodeLayouts[id]!;
  }

  const edgeLayouts: Diagram["edgeLayouts"] = { ...diagram.edgeLayouts };
  for (const [id, edgeLayout] of Object.entries(slice.edgeLayouts)) {
    if (diagram.snapshot.connections[id]) edgeLayouts[id] = edgeLayout;
  }

  return {
    ...diagram,
    snapshot: { ...diagram.snapshot, components },
    nodeLayouts,
    edgeLayouts,
    viewport: slice.viewport,
  };
}

export const SEED_SF_BUILDERS: ReadonlyArray<() => Diagram> = [
  buildContextDiagram,
  buildContainerDiagram,
  buildComponentDiagram,
  buildDeploymentDiagram,
];

export function buildDiagrams(): Record<string, Diagram> {
  const diagrams = SEED_SF_BUILDERS.map((build) => withGeneratedLayout(build()));
  return Object.fromEntries(diagrams.map((diagram) => [diagram.id, diagram]));
}

export const SEED_SF_DIAGRAMS: Record<string, Diagram> = buildDiagrams();
export const SEED_SF_FOLDERS: Record<string, Folder> = buildFolders();
