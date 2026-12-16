import { HelpCircle } from "lucide-react";
import UnknownNode from "@/features/canvas/nodes/UnknownNode";
import { SPREAD_HANDLES } from "@/features/canvas/nodes/node-types/handle-spec";
import { versionBadgePropsForNode } from "@/features/canvas/nodes/node-types/compare-node-badges";
import { COMPONENT_TYPE_UNKNOWN } from "@/features/diagram/model/component-type-constants";
import { isUnknownComponent } from "@/features/diagram/model/component.guards";
import { appI18n as i18n } from "@/lib/i18n/appI18n";
import { MAX_HANDLES, MIN_HANDLES } from "@/features/diagram/model/layout.constants";
import type { NodeBuildContext } from "@/features/canvas/nodes/node-types/types";
import type { ElementDescriptor, ElementInspectorProps } from "../element.types";
import { createElement } from "react";
import UnknownElementPanel from "@/features/canvas/panels/ElementPanel/UnknownElementPanel";

const UNKNOWN_DEFAULT_W = 240;

function clampSlots(count: number): number {
  return Math.min(MAX_HANDLES, Math.max(MIN_HANDLES, count));
}

/**
 * The handle slots the node renders, one per edge a side: it declares spread
 * handles, and an edge whose slot is not rendered is dropped by React Flow.
 */
function slotsFor(id: string, ctx: NodeBuildContext) {
  const counts = ctx.connectionCounts[id] ?? { incoming: 0, outgoing: 0 };
  return {
    incomingCount: clampSlots(counts.incoming),
    outgoingCount: clampSlots(counts.outgoing),
  };
}
const UNKNOWN_DEFAULT_H = 140;

/** Every component the canvas draws as unknown gets this panel, whatever its stored type. */
function UnknownInspector(props: ElementInspectorProps) {
  return createElement(UnknownElementPanel, props);
}

/**
 * The declared type for content Structura cannot interpret.
 *
 * Also the degradation target the canvas falls back to for a plugin-typed
 * component whose plugin is absent — which is why it keeps rendering opaque
 * payloads rather than refusing them. After F9 it is also the landing type for
 * any unrecognised built-in-shaped `Component.type` (the catch-all is gone).
 */
export const unknownElement: ElementDescriptor = {
  id: COMPONENT_TYPE_UNKNOWN,
  family: "structural",
  labelKey: "elements.unknown.label",
  descriptionKey: "elements.unknown.description",

  model: {
    createComponent: (base) => ({ ...base, type: COMPONENT_TYPE_UNKNOWN, rawContent: "" }),
    defaultSize: { width: UNKNOWN_DEFAULT_W, height: UNKNOWN_DEFAULT_H },
    patchableKeys: ["rawContent"],
  },

  canvas: {
    rfType: COMPONENT_TYPE_UNKNOWN,
    component: UnknownNode,
    handles: SPREAD_HANDLES,
    role: "custom-shape",
    zIndex: 1,
    connectable: true,
    canHaveParent: true,
    canBeParent: false,
    canBeConnectionSource: true,
    derivesSize: false,

    buildData: (comp, ctx) => {
      // Also the degradation target for plugin-typed components whose plugin is
      // absent, and for a type no longer built in (a removed family's element in
      // a saved diagram): show the name and the type, never touch the data.
      const own = isUnknownComponent(comp);
      return {
        elementId: comp.id,
        name: comp.name,
        rawContent: own ? comp.rawContent : undefined,
        // The type the canvas could not draw (a removed family's, an absent plugin's).
        originalType: own ? undefined : comp.type,
        isSelected: ctx.selectedNodeId === comp.id,
        ...slotsFor(comp.id, ctx),
        ...versionBadgePropsForNode(ctx, comp.id),
      };
    },

    buildStyle: (comp, ctx) => {
      const layout = ctx.resolvedNodeLayouts[comp.id];
      return {
        width: layout?.width ?? UNKNOWN_DEFAULT_W,
        height: layout?.height ?? UNKNOWN_DEFAULT_H,
      };
    },
  },

  palette: {
    categoryId: "canvas",
    icon: { kind: "lucide", icon: HelpCircle },
    accent: { kind: "neutral" },
    searchKeys: ["unknown", "desconhecido", "raw", "opaque"],
  },

  inspector: {
    panel: UnknownInspector,
  },

  export: {
    drawio: {
      toExportNode: (comp, base) => ({
        ...base,
        kind: "passthrough",
        name: comp.name,
        description: isUnknownComponent(comp) ? comp.rawContent : comp.type,
        originType: comp.type,
        originLabel: i18n.t("elements.unknown.label"),
      }),
    },
  },
};
