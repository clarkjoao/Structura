import type { Component } from "@/features/diagram/model/component.types";
import type { NodeLayout } from "@/features/diagram/model/layout.types";
import {
  API_GROUP_ENDPOINT_H,
  API_GROUP_FRAME_W,
  API_GROUP_HEADER_H,
} from "@/features/diagram/model/layout.constants";
import { isApiGroupComponent } from "@/features/diagram/model/component.guards";
import type { AppliedLayout } from "./applyLayout";

/**
 * Where an api-group's endpoints sit inside it: one full-width row each, the first right under the
 * header and the rest stacked, in the order they have now (their stored `y`, then their id).
 *
 * The layout leaves endpoints out of the graph, since the group packs them itself, so nothing
 * else moves a row that was stored somewhere else — a seed or an import that predates the
 * header's height draws the first row over the group's subtitle. Arranging puts them back on the
 * rows the app itself writes when an endpoint is added (`handleEndpointInsertion`).
 */
export function apiGroupRowLayouts(
  components: Record<string, Component>,
  nodeLayouts: Record<string, NodeLayout>,
): AppliedLayout[] {
  const rows = new Map<string, Component[]>();
  for (const component of Object.values(components)) {
    if (component.type !== "endpoint" || !component.parentId) continue;
    const parent = components[component.parentId];
    if (!parent || !isApiGroupComponent(parent)) continue;
    rows.set(parent.id, [...(rows.get(parent.id) ?? []), component]);
  }

  const layouts: AppliedLayout[] = [];
  for (const endpoints of rows.values()) {
    endpoints.sort(
      (a, b) =>
        (nodeLayouts[a.id]?.y ?? 0) - (nodeLayouts[b.id]?.y ?? 0) || a.id.localeCompare(b.id),
    );
    endpoints.forEach((endpoint, index) => {
      layouts.push({
        elementId: endpoint.id,
        x: 0,
        y: API_GROUP_HEADER_H + index * API_GROUP_ENDPOINT_H,
        width: API_GROUP_FRAME_W,
        height: API_GROUP_ENDPOINT_H,
      });
    });
  }
  return layouts;
}
