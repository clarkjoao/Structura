import type { ComponentType } from "@/features/diagram/model/component.types";
import {
  COMPONENT_TYPE_TEXT,
  isC4Type,
  isPanelKind,
  isPanelType,
  isPluginComponentType,
  isProcessNodeType,
  COMPONENT_TYPE_PROCESS_NODE,
} from "@/features/diagram/model/component-type-constants";
import { isFlowNodeShape } from "@/features/diagram/model/flow-node-shapes";
import type {
  GeneratedEdgeInput,
  GeneratedNodeInput,
} from "@/features/diagram/store/slices/generated-graph.slice";
import { cloudServiceIdWrite } from "@/features/diagram/model/cloud-service-id";
import { getElement } from "@/features/elements/element.registry";
import { getCloudFamily } from "@/features/elements/families/cloud-family.registry";
import type { ImportResult, PluginComponentInput, PluginConnectionInput } from "./plugin.types";

// Leaf imports, not the `@/features/diagram` barrel: the embed preview uses this module and
// must not pull the store's whole surface (or the editor) into its entry.

/** Whether `type` is a category of a registered catalog family (aws-database, oss-messaging, …). */
function isCatalogCategoryType(type: string): boolean {
  const family = getElement(type)?.family;
  if (family === undefined) return false;
  return getCloudFamily(family)?.categories.some((category) => category.id === type) === true;
}

/**
 * The type an imported component is created with. C4 shapes, panels, text (since 1.12), catalog
 * categories, process nodes (since 1.24) and plugin-namespaced types are kept; other built-ins carry semantics a plain data
 * input cannot express (an endpoint's handlers, a note's body) and degrade to `unknown`, as
 * before 1.3. A text element's text is its name.
 */
function importedType(type: string | undefined): ComponentType {
  if (type === undefined) return "unknown";
  if (type === COMPONENT_TYPE_TEXT) return COMPONENT_TYPE_TEXT;
  if (isC4Type(type) || isPanelType(type) || isPluginComponentType(type)) return type;
  // A flowchart element (since 1.24); a legacy alias maps to the current type.
  if (isProcessNodeType(type)) return COMPONENT_TYPE_PROCESS_NODE;
  if (isCatalogCategoryType(type)) return type as ComponentType;
  return "unknown";
}

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/**
 * The inputs a plugin's untrusted data can be drawn from: a string key and a finite position;
 * a missing name falls back to the key, a non-finite size is dropped.
 */
function validComponents(inputs: readonly unknown[]): PluginComponentInput[] {
  return inputs.flatMap((input): PluginComponentInput[] => {
    if (!isRecord(input) || typeof input.key !== "string" || input.key === "") return [];
    if (!finite(input.x) || !finite(input.y)) return [];
    const { width, height, ...rest } = input as unknown as PluginComponentInput;
    return [
      {
        ...rest,
        name: typeof input.name === "string" ? input.name : input.key,
        type: typeof input.type === "string" ? input.type : undefined,
        description: typeof input.description === "string" ? input.description : undefined,
        parentKey: typeof input.parentKey === "string" ? input.parentKey : undefined,
        panelKind: typeof input.panelKind === "string" ? input.panelKind : undefined,
        flowShape: isFlowNodeShape(input.flowShape) ? input.flowShape : undefined,
        ...(finite(width) ? { width } : {}),
        ...(finite(height) ? { height } : {}),
      },
    ];
  });
}

function validConnections(inputs: readonly unknown[]): PluginConnectionInput[] {
  return inputs.flatMap((input): PluginConnectionInput[] =>
    isRecord(input) && typeof input.source === "string" && typeof input.target === "string"
      ? [
          {
            source: input.source,
            target: input.target,
            ...(typeof input.label === "string" ? { label: input.label } : {}),
          },
        ]
      : [],
  );
}

/**
 * `parentKey`s that stay inside the batch and close a loop are dropped, so the store is never
 * handed a cycle. Keys outside the batch are left for the store to resolve against the diagram.
 */
function parentKeysWithoutCycles(inputs: readonly PluginComponentInput[]): Map<string, string> {
  const parentOf = new Map<string, string>();
  for (const input of inputs) {
    if (input.parentKey !== undefined) parentOf.set(input.key, input.parentKey);
  }
  for (const input of inputs) {
    const seen = new Set([input.key]);
    for (let key = input.key; parentOf.has(key);) {
      const parent = parentOf.get(key)!;
      if (seen.has(parent)) {
        parentOf.delete(key);
        break;
      }
      seen.add(parent);
      key = parent;
    }
  }
  return parentOf;
}

/**
 * Importer-shaped data (plugin API 1.3) as store input for `insertGeneratedGraph`: malformed
 * entries dropped, the type policy applied, parent cycles cut, keys as external ids. Shared by plugin imports and the
 * embed preview, so a graph posted to the preview draws exactly what importing it would.
 */
export function toGeneratedGraph(
  result: Pick<ImportResult, "components" | "connections">,
  /**
   * Whether a diagram exists. A `linkedDiagramId` is kept only for one that does; without this,
   * none is (the embed preview has no diagrams to open).
   */
  diagramExists: (id: string) => boolean = () => false,
): {
  nodes: GeneratedNodeInput[];
  edges: GeneratedEdgeInput[];
} {
  const components = validComponents(Array.isArray(result.components) ? result.components : []);
  const parentOf = parentKeysWithoutCycles(components);
  const nodes = components.map((input): GeneratedNodeInput => {
    const technology = typeof input.technology === "string" ? input.technology : undefined;
    const type = importedType(input.type);
    return {
      externalId: input.key,
      type,
      name: input.name,
      ...(input.description !== undefined ? { description: input.description } : {}),
      parentExternalId: parentOf.get(input.key) ?? null,
      // An unknown panel kind is dropped: the panel is a default one.
      ...(input.panelKind !== undefined && isPanelKind(input.panelKind)
        ? { panelKind: input.panelKind }
        : {}),
      // A process node always has a shape (an unknown one is a rectangle); others never do.
      ...(isProcessNodeType(type) ? { flowShape: input.flowShape ?? "rectangle" } : {}),
      ...cloudServiceIdWrite(
        typeof input.cloudServiceId === "string" ? input.cloudServiceId : undefined,
      ),
      ...(technology !== undefined ? { technology } : {}),
      ...(typeof input.linkedDiagramId === "string" && diagramExists(input.linkedDiagramId)
        ? { linkedDiagramId: input.linkedDiagramId }
        : {}),
      x: input.x,
      y: input.y,
      ...(input.width !== undefined ? { width: input.width } : {}),
      ...(input.height !== undefined ? { height: input.height } : {}),
    };
  });
  const connections = validConnections(Array.isArray(result.connections) ? result.connections : []);
  const edges = connections.map((connection): GeneratedEdgeInput => ({
    sourceExternalId: connection.source,
    targetExternalId: connection.target,
    label: connection.label ?? "",
  }));
  return { nodes, edges };
}
