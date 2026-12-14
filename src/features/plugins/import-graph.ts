import type { ComponentType } from "@/features/diagram/model/component.types";
import {
  COMPONENT_TYPE_TEXT,
  isC4Type,
  isPanelKind,
  isPanelType,
  isPluginComponentType,
  isProcessNodeType,
  isDbTableType,
  COMPONENT_TYPE_PROCESS_NODE,
  COMPONENT_TYPE_DB_TABLE,
} from "@/features/diagram/model/component-type-constants";
import { isFlowNodeShape } from "@/features/diagram/model/flow-node-shapes";
import type {
  GeneratedEdgeInput,
  GeneratedFlowInput,
  GeneratedFlowStepInput,
  GeneratedNodeInput,
} from "@/features/diagram/store/slices/generated-graph.slice";
import type {
  ConnectionInteraction,
  ConnectionKind,
} from "@/features/diagram/model/connection.types";
import type { FlowConditionKind } from "@/features/diagram/model/flow.types";
import { cloudServiceIdWrite } from "@/features/diagram/model/cloud-service-id";
import { isBoundaryType } from "@/features/diagram/model/boundary-type";
import { getElement } from "@/features/elements/element.registry";
import { getCloudFamily } from "@/features/elements/families/cloud-family.registry";
import type {
  ImportResult,
  PluginComponentInput,
  PluginConnectionInput,
  PluginTableColumn,
} from "./plugin.types";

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
  // A database table with its columns (since 1.26).
  if (isDbTableType(type)) return COMPONENT_TYPE_DB_TABLE;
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
        boundaryType: isBoundaryType(input.boundaryType) ? input.boundaryType : undefined,
        domain:
          typeof input.domain === "string" && input.domain.trim() ? input.domain.trim() : undefined,
        iconId: typeof input.iconId === "string" ? input.iconId : undefined,
        flowShape: isFlowNodeShape(input.flowShape) ? input.flowShape : undefined,
        columns: Array.isArray(input.columns) ? validColumns(input.columns) : undefined,
        ...(finite(width) ? { width } : {}),
        ...(finite(height) ? { height } : {}),
      },
    ];
  });
}

const INTERACTIONS: ReadonlySet<string> = new Set(["sync", "async"]);
const CONNECTION_KINDS: ReadonlySet<string> = new Set(["call", "event", "command", "dependency"]);
const isInteraction = (value: unknown): value is ConnectionInteraction =>
  typeof value === "string" && INTERACTIONS.has(value);
const isConnectionKind = (value: unknown): value is ConnectionKind =>
  typeof value === "string" && CONNECTION_KINDS.has(value);

/** Columns with a non-empty name; flags only when `true`. */
function validColumns(inputs: readonly unknown[]): PluginTableColumn[] {
  return inputs.flatMap((input): PluginTableColumn[] => {
    if (!isRecord(input) || typeof input.name !== "string" || input.name.trim() === "") return [];
    return [
      {
        name: input.name,
        dataType: typeof input.dataType === "string" ? input.dataType : "",
        ...(input.primaryKey === true ? { primaryKey: true } : {}),
        ...(input.foreignKey === true ? { foreignKey: true } : {}),
        ...(input.unique === true ? { unique: true } : {}),
        ...(input.nullable === true ? { nullable: true } : {}),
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
            ...(typeof input.key === "string" && input.key !== "" ? { key: input.key } : {}),
            ...(typeof input.technology === "string" && input.technology !== ""
              ? { technology: input.technology }
              : {}),
            ...(isInteraction(input.interaction) ? { interaction: input.interaction } : {}),
            ...(isConnectionKind(input.kind) ? { kind: input.kind } : {}),
          },
        ]
      : [],
  );
}

const CONDITION_KINDS: ReadonlySet<string> = new Set([
  "alt",
  "opt",
  "loop",
  "par",
  "critical",
  "break",
]);
const isConditionKind = (value: unknown): value is FlowConditionKind =>
  typeof value === "string" && CONDITION_KINDS.has(value);
const optionalText = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

/**
 * Flows (plugin API 1.25): steps need a unique string key; `next` and branch targets that name
 * no step of the same flow are dropped, as are unknown kinds. References to elements and
 * connections are left for the store to resolve.
 */
function validFlows(inputs: readonly unknown[]): GeneratedFlowInput[] {
  return inputs.flatMap((input): GeneratedFlowInput[] => {
    if (!isRecord(input) || !Array.isArray(input.steps)) return [];
    const raw = input.steps.filter(
      (step): step is Record<string, unknown> =>
        isRecord(step) && typeof step.key === "string" && step.key !== "",
    );
    const keys = new Set<string>();
    const unique = raw.filter((step) => {
      const key = String(step.key);
      if (keys.has(key)) return false;
      keys.add(key);
      return true;
    });
    if (unique.length === 0) return [];
    const target = (value: unknown) =>
      typeof value === "string" && keys.has(value) ? value : undefined;
    const steps = unique.map((step): GeneratedFlowStepInput => {
      const branches = Array.isArray(step.branches)
        ? step.branches.flatMap((branch): Array<{ label: string; next: string }> => {
            const next = isRecord(branch) ? target(branch.next) : undefined;
            return next && isRecord(branch)
              ? [{ label: typeof branch.label === "string" ? branch.label : "", next }]
              : [];
          })
        : [];
      return {
        key: String(step.key),
        kind: step.kind === "condition" || step.kind === "note" ? step.kind : "action",
        title: optionalText(step.title),
        componentKey: optionalText(step.componentKey),
        connectionKey: optionalText(step.connectionKey),
        note: optionalText(step.note),
        description: optionalText(step.description),
        payload: optionalText(step.payload),
        payloadDirection:
          step.payloadDirection === "request" || step.payloadDirection === "response"
            ? step.payloadDirection
            : undefined,
        duration: optionalText(step.duration),
        isAsync: step.isAsync === true ? true : undefined,
        next: target(step.next),
        branches,
        conditionKind: isConditionKind(step.conditionKind) ? step.conditionKind : undefined,
        conditionLabel: optionalText(step.conditionLabel),
      };
    });
    return [
      {
        name: typeof input.name === "string" && input.name.trim() !== "" ? input.name : "Flow",
        description: optionalText(input.description),
        entryKey: target(input.entryKey) ?? steps[0].key,
        steps,
      },
    ];
  });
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
  result: Pick<ImportResult, "components" | "connections" | "flows">,
  /**
   * Whether a diagram exists. A `linkedDiagramId` is kept only for one that does; without this,
   * none is (the embed preview has no diagrams to open).
   */
  diagramExists: (id: string) => boolean = () => false,
  /** Whether an icon is in the library. An `iconId` is kept only for one that is. */
  iconExists: (id: string) => boolean = () => false,
): {
  nodes: GeneratedNodeInput[];
  edges: GeneratedEdgeInput[];
  flows: GeneratedFlowInput[];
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
      ...(isBoundaryType(input.boundaryType) ? { boundaryType: input.boundaryType } : {}),
      ...(typeof input.domain === "string" && input.domain.trim()
        ? { domain: input.domain.trim() }
        : {}),
      ...(input.iconId !== undefined && iconExists(input.iconId)
        ? { customIconId: input.iconId }
        : {}),
      // A process node always has a shape (an unknown one is a rectangle); others never do.
      ...(isProcessNodeType(type) ? { flowShape: input.flowShape ?? "rectangle" } : {}),
      ...(isDbTableType(type) && input.columns ? { columns: input.columns } : {}),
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
    ...(connection.key !== undefined ? { externalId: connection.key } : {}),
    ...(connection.technology !== undefined ? { technology: connection.technology } : {}),
    ...(connection.interaction !== undefined ? { interaction: connection.interaction } : {}),
    ...(connection.kind !== undefined ? { kind: connection.kind } : {}),
  }));
  const flows = validFlows(Array.isArray(result.flows) ? result.flows : []);
  return { nodes, edges, flows };
}
