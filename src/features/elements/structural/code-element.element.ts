import { FileCode2 } from "lucide-react";
import { createElement } from "react";
import CodeElementNode from "@/features/canvas/nodes/CodeElementNode";
import CodeElementPanel from "@/features/canvas/panels/ElementPanel/CodeElementPanel";
import { SINGLE_PAIR_HANDLES } from "@/features/canvas/nodes/node-types/handle-spec";
import { versionBadgePropsForNode } from "@/features/canvas/nodes/node-types/compare-node-badges";
import { COMPONENT_TYPE_CODE_ELEMENT } from "@/features/diagram/model/component-type-constants";
import { CODE_ELEMENT_W, codeElementHeightFor } from "@/features/diagram/model/code-element-size";
import { isCodeElementComponent } from "@/features/diagram/model/component.guards";
import type { ElementDescriptor, ElementInspectorProps } from "../element.types";

/** See `JsonViewerInspector`: narrowing here is what keeps the contract cast-free. */
function CodeElementInspector(props: ElementInspectorProps) {
  const { component, ...rest } = props;
  if (!isCodeElementComponent(component)) return null;
  return createElement(CodeElementPanel, { component, ...rest });
}

/**
 * C4 Level 4: a class, interface, enum, function or module that a component is implemented by,
 * drawn as a UML-style box. It lives in a diagram whose level is `code`, linked from the component
 * it breaks down (the same drill-down every C4 level uses); it is not nested inside the component's
 * card.
 */
export const codeElementElement: ElementDescriptor = {
  id: COMPONENT_TYPE_CODE_ELEMENT,
  family: "structural",
  labelKey: "nodeTypes.code-element",
  descriptionKey: "elements.code-element.description",

  model: {
    createComponent: (base) => ({
      ...base,
      type: COMPONENT_TYPE_CODE_ELEMENT,
      codeKind: "class",
      members: [],
    }),
    // A new element has no members: `codeElementHeightFor(0)`, the size it paints at.
    defaultSize: { width: CODE_ELEMENT_W, height: codeElementHeightFor(0) },
    patchableKeys: ["codeKind", "members", "customColor"],
  },

  canvas: {
    rfType: COMPONENT_TYPE_CODE_ELEMENT,
    component: CodeElementNode,
    handles: SINGLE_PAIR_HANDLES,
    role: "custom-shape",
    zIndex: 1,
    connectable: true,
    canHaveParent: true,
    canBeParent: false,
    // Code depends on code: a class calls, extends or uses another.
    canBeConnectionSource: true,
    // The painted height is the member count, not the stored layout.
    derivesSize: true,

    buildData: (comp, ctx) => {
      if (!isCodeElementComponent(comp)) return {};
      return {
        elementId: comp.id,
        name: comp.name,
        codeKind: comp.codeKind,
        members: comp.members ?? [],
        customColor: comp.customColor,
        isSelected: ctx.selectedNodeId === comp.id,
        ...versionBadgePropsForNode(ctx, comp.id),
      };
    },

    buildStyle: (comp) => {
      if (!isCodeElementComponent(comp)) return undefined;
      return { width: CODE_ELEMENT_W, height: codeElementHeightFor((comp.members ?? []).length) };
    },
  },

  palette: {
    categoryId: "canvas",
    icon: { kind: "lucide", icon: FileCode2 },
    accent: { kind: "neutral" },
    searchKeys: ["code", "class", "interface", "function", "method", "uml", "level 4", "codigo"],
  },

  inspector: {
    panel: CodeElementInspector,
  },

  export: {
    drawio: {
      toExportNode: (comp, base) => {
        if (!isCodeElementComponent(comp)) {
          throw new Error(`[elements] code-element export received a ${comp.type} component.`);
        }
        return {
          ...base,
          kind: "codeElement",
          name: comp.name,
          codeKind: comp.codeKind,
          members: (comp.members ?? []).map((member) => member.text),
        };
      },
    },
  },
};
