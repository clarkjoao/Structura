import type { PluginComponentInput, PluginConnectionInput } from "../types/plugin.types";
import { ELEMENT_TYPES, componentTypeOf, elementByXsi, slugOf } from "./elements";
import type { ArchimateRead } from "./read";
import { problem } from "./read";

/**
 * ArchiMate exchange → the importer vocabulary (no positions: the host places the graph).
 * An element is a component of this plugin's pack (type `structura-plugin-archimate/<layer>`, catalog
 * service the element's slug, e.g. `business-actor`) with its
 * documentation as the description; a relationship is a connection labelled with its name and
 * carrying its ArchiMate type as the technology. When the model has views, the first is drawn:
 * its elements, and the relationships its connections show; otherwise everything.
 */
export function toGraph(
  read: ArchimateRead,
  anchor: { x: number; y: number },
): {
  components: PluginComponentInput[];
  connections: PluginConnectionInput[];
  problems: ReturnType<typeof problem>[];
} {
  const view = read.views[0];
  const problems = [];
  if (view && read.views.length > 1) {
    problems.push(
      problem("ARCHIMATE_VIEW_DRAWN", "info", {
        view: view.name || view.id,
        count: read.views.length,
      }),
    );
  }
  const shown = view ? new Set(view.elementRefs) : null;
  const shownRelationships = view ? new Set(view.relationshipRefs) : null;

  const components: PluginComponentInput[] = [];
  const drawn = new Set<string>();
  for (const element of read.elements) {
    if (shown && !shown.has(element.id)) continue;
    const type = elementByXsi(element.type);
    if (!type) continue;
    drawn.add(element.id);
    components.push({
      key: element.id,
      name: element.name,
      type: componentTypeOf(type),
      cloudServiceId: slugOf(type.xsi),
      technology: type.name,
      ...(element.documentation ? { description: element.documentation } : {}),
      x: anchor.x,
      y: anchor.y,
    });
  }

  const connections: PluginConnectionInput[] = [];
  for (const relationship of read.relationships) {
    if (shownRelationships && !shownRelationships.has(relationship.id)) continue;
    if (!drawn.has(relationship.source) || !drawn.has(relationship.target)) continue;
    connections.push({
      key: relationship.id,
      source: relationship.source,
      target: relationship.target,
      ...(relationship.name ? { label: relationship.name } : {}),
      technology: relationship.type,
      interaction: "sync",
    });
  }
  return { components, connections, problems };
}

/** How many element types the catalog has (for the guide and tests). */
export const ELEMENT_TYPE_COUNT = ELEMENT_TYPES.length;
