import { ArrowRightLeft } from "lucide-react";
import { createElement } from "react";
import ContractNode from "@/features/canvas/nodes/ContractNode";
import ContractPanel from "@/features/canvas/panels/ElementPanel/ContractPanel";
import { SINGLE_PAIR_HANDLES } from "@/features/canvas/nodes/node-types/handle-spec";
import { COMPONENT_TYPE_CONTRACT } from "@/features/diagram/model/component-type-constants";
import { isContractComponent } from "@/features/diagram/model/component.guards";
import { CONTRACT_W, contractHeightFor } from "@/features/diagram/model/layout.constants";
import { appI18n as i18n } from "@/lib/i18n/appI18n";
import type { ElementDescriptor, ElementInspectorProps } from "../element.types";

/** See `JsonViewerInspector`: narrowing here is what keeps the contract cast-free. */
function ContractInspector(props: ElementInspectorProps) {
  const { component, ...rest } = props;
  if (!isContractComponent(component)) return null;
  return createElement(ContractPanel, { component, ...rest });
}

export const contractElement: ElementDescriptor = {
  id: COMPONENT_TYPE_CONTRACT,
  family: "structural",
  labelKey: "quickInsert.typeContract",
  descriptionKey: "elements.contract.description",

  model: {
    createComponent: (base) => ({
      ...base,
      type: COMPONENT_TYPE_CONTRACT,
      requestFields: [],
      responseFields: [],
    }),
    defaultSize: { width: CONTRACT_W, height: contractHeightFor(0, 0) },
    patchableKeys: ["requestFields", "responseFields", "customColor"],
  },

  canvas: {
    rfType: COMPONENT_TYPE_CONTRACT,
    component: ContractNode,
    handles: SINGLE_PAIR_HANDLES,
    role: "custom-shape",
    zIndex: 1,
    connectable: true,
    canHaveParent: true,
    canBeParent: false,
    canBeConnectionSource: true,
    // The height is the two field lists, like a db-table's is its columns.
    derivesSize: true,

    buildData: (comp, ctx) => {
      if (!isContractComponent(comp)) return {};
      return {
        elementId: comp.id,
        name: comp.name,
        requestFields: comp.requestFields,
        responseFields: comp.responseFields,
        customColor: comp.customColor,
        isSelected: ctx.selectedNodeId === comp.id,
      };
    },

    buildStyle: (comp) => {
      if (!isContractComponent(comp)) return undefined;
      return {
        width: CONTRACT_W,
        height: contractHeightFor(comp.requestFields.length, comp.responseFields.length),
      };
    },
  },

  palette: {
    categoryId: "canvas",
    icon: { kind: "lucide", icon: ArrowRightLeft },
    accent: { kind: "neutral" },
    searchKeys: ["contract", "contrato", "request", "response", "requisicao", "resposta", "schema"],
  },

  inspector: {
    panel: ContractInspector,
  },

  export: {
    drawio: {
      toExportNode: (comp, base) => {
        if (!isContractComponent(comp)) {
          throw new Error(`[elements] contract export received a ${comp.type} component.`);
        }
        const lines = (title: string, fields: typeof comp.requestFields) =>
          fields.length === 0
            ? []
            : [`${title}:`, ...fields.map((f) => `${f.name}: ${f.fieldType}`)];
        // A passthrough: draw.io has no shape for a request/response pair, and the
        // box reads the same with the field lists as its body.
        return {
          ...base,
          kind: "passthrough",
          name: comp.name,
          description: [
            ...lines(i18n.t("contract.request"), comp.requestFields),
            ...lines(i18n.t("contract.response"), comp.responseFields),
          ].join("\n"),
          originType: comp.type,
          originLabel: i18n.t("quickInsert.typeContract"),
        };
      },
    },
  },
};
