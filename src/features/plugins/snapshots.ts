import { isPanelComponent } from "@/features/diagram/model/component.guards";
import { resolveKindPolicy } from "@/features/diagram-kinds/policy";
import type {
  Component,
  ComponentPatch,
  Connection,
  Diagram,
  Flow,
  FlowStep,
  NodeLayout,
  ServiceDefinition,
} from "@/features/diagram";
import { resolveCloudServiceId } from "@/features/diagram/model/cloud-service-id";
import { resolveConnectionSemantics } from "@/features/diagram/model/connection-defaults";
import type { VersionDiff } from "@/features/diagram/model/diagram.types";
import {
  modifiedComponentsOf,
  modifiedConnectionsOf,
  resolveVersionSnapshot,
  versionConflicts,
} from "@/features/diagram/utils/version.utils";
import type {
  DiagramSnapshot,
  PluginComponentPatch,
  PluginComponentSnapshot,
  PluginConnectionSnapshot,
  PluginFlowSnapshot,
  PluginFlowStepSnapshot,
  PluginServicePatch,
  PluginServiceSnapshot,
  PluginVersionSnapshot,
} from "./plugin.types";

/**
 * Pure mappers between domain objects and the read-only projections plugins see.
 * Snapshot fields grow additively, by API minor version — never expose domain internals
 * (NodeBuildContext, store references, React Flow objects) here.
 */

export function toComponentSnapshot(
  component: Component,
  layout?: NodeLayout,
): PluginComponentSnapshot {
  const x = layout?.x ?? component.x;
  const y = layout?.y ?? component.y;
  // Read only: plugins change the catalog service through applyChanges, never here.
  const cloudServiceId = resolveCloudServiceId(component) ?? null;
  const technology =
    "technology" in component && typeof component.technology === "string"
      ? component.technology
      : null;
  return {
    id: component.id,
    type: component.type,
    label: component.name,
    description: component.description,
    parentId: component.parentId,
    position: x !== undefined && y !== undefined ? { x, y } : null,
    size:
      layout?.width !== undefined && layout?.height !== undefined
        ? { width: layout.width, height: layout.height }
        : null,
    tags: [...(component.tags ?? [])],
    serviceId: component.serviceId ?? null,
    cloudServiceId,
    technology,
    linkedDiagramId: component.linkedDiagramId ?? null,
    boundaryType: isPanelComponent(component) ? (component.boundaryType ?? null) : null,
    domain: isPanelComponent(component) ? (component.domain ?? null) : null,
  };
}

export function toConnectionSnapshot(connection: Connection): PluginConnectionSnapshot {
  // v1.25 — a pre-v16 `intent` reads as its interaction and kind, as everywhere else.
  const { interaction, kind } = resolveConnectionSemantics(connection);
  return {
    id: connection.id,
    sourceId: connection.sourceId,
    targetId: connection.targetId,
    label: connection.label,
    description: connection.description ?? null,
    technology: connection.technology ?? null,
    interaction,
    kind: kind ?? null,
  };
}

/** A flow's steps in reading order: the entry, then `next` and branches depth first, then the rest. */
function stepsInReadingOrder(flow: Flow): FlowStep[] {
  const ordered: FlowStep[] = [];
  const seen = new Set<string>();
  const visit = (id: string | undefined) => {
    const step = id ? flow.steps[id] : undefined;
    if (!step || seen.has(step.id)) return;
    seen.add(step.id);
    ordered.push(step);
    for (const branch of step.branches ?? []) visit(branch.nextId);
    visit(step.next);
  };
  visit(flow.entryStepId);
  for (const id of Object.keys(flow.steps)) visit(id);
  return ordered;
}

function toFlowStepSnapshot(step: FlowStep): PluginFlowStepSnapshot {
  return {
    id: step.id,
    kind: step.type,
    title: step.title ?? null,
    componentId: step.componentId ?? null,
    connectionId: step.connectionId ?? null,
    note: step.note ?? null,
    description: step.description ?? null,
    payload: step.payload ?? null,
    payloadDirection: step.payloadDirection ?? null,
    duration: step.duration ?? null,
    isAsync: step.isAsync === true,
    next: step.next ?? null,
    branches: (step.branches ?? []).map((branch) => ({ label: branch.label, next: branch.nextId })),
    conditionKind: step.conditionKind ?? null,
    conditionLabel: step.conditionLabel ?? null,
  };
}

/** v1.25 — a flow as plugins see it, read only. */
export function toFlowSnapshot(flow: Flow): PluginFlowSnapshot {
  return {
    id: flow.id,
    name: flow.name,
    description: flow.description ?? null,
    entryStepId: flow.entryStepId ?? null,
    steps: stepsInReadingOrder(flow).map(toFlowStepSnapshot),
  };
}

export function toServiceSnapshot(service: ServiceDefinition): PluginServiceSnapshot {
  return {
    id: service.id,
    name: service.name,
    description: service.description,
    repositoryUrl: service.repositoryUrl,
    technology: [...service.technology],
    owner: service.owner ?? null,
    tags: [...(service.tags ?? [])],
  };
}

/**
 * The diagram as plugins read it. With `version: "active"` (what `getDiagram` asks for since
 * 1.14) the active Version is applied and named in `activeVersion`; `{ key }` applies that
 * Version (the base when there is none); otherwise the base.
 */
export function toDiagramSnapshot(
  diagram: Diagram,
  options: { version?: "active" | "base" | { key: string } } = {},
): DiagramSnapshot {
  const wanted = options.version;
  const version =
    wanted === "active"
      ? diagram.activeVersionId
        ? diagram.versions?.[diagram.activeVersionId]
        : undefined
      : typeof wanted === "object"
        ? Object.values(diagram.versions ?? {}).find((v) => v.key === wanted.key)
        : undefined;
  const resolved = resolveVersionSnapshot(diagram, version?.id ?? null);
  const snapshot: DiagramSnapshot = {
    id: diagram.id,
    name: diagram.name,
    description: diagram.description ?? null,
    folderId: diagram.folderId ?? null,
    components: Object.values(resolved.components).map((component) =>
      toComponentSnapshot(component, resolved.nodeLayouts[component.id]),
    ),
    connections: Object.values(resolved.connections).map(toConnectionSnapshot),
    flows: Object.values(diagram.snapshot.flows ?? {}).map(toFlowSnapshot),
  };
  // v1.16 — the kind, read only (ADR-0014); a freehand diagram's snapshot is unchanged.
  const policy = resolveKindPolicy(diagram);
  if (policy.type !== "freehand") {
    snapshot.kind = policy.type === "kind-unavailable" ? policy.kindId : policy.descriptor.id;
    snapshot.kindMode = policy.type === "kind" ? "kind" : "freehand";
    snapshot.kindAvailable = policy.type !== "kind-unavailable";
  }
  if (options.version !== undefined) {
    snapshot.activeVersion = version
      ? { id: version.id, key: version.key ?? null, status: version.status ?? null }
      : null;
  }
  return snapshot;
}

/** One Version as plugins see it. */
export function toVersionSnapshot(diagram: Diagram, version: VersionDiff): PluginVersionSnapshot {
  return {
    id: version.id,
    key: version.key ?? null,
    name: version.name,
    status: version.status ?? null,
    ownerPluginId: version.ownerPluginId ?? null,
    added: {
      componentIds: Object.keys(version.addedComponents),
      connectionIds: Object.keys(version.addedConnections),
    },
    modified: {
      componentIds: Object.keys(modifiedComponentsOf(version)),
      connectionIds: Object.keys(modifiedConnectionsOf(version)),
    },
    removed: {
      componentIds: [...version.removedComponentIds],
      connectionIds: [...version.removedConnectionIds],
    },
    conflicts: versionConflicts(diagram, version.id).map((c) => c.id),
  };
}

/** Reduce a plugin patch to the whitelisted component fields, dropping anything else. */
export function sanitizeComponentPatch(patch: PluginComponentPatch): ComponentPatch {
  const result: ComponentPatch = {};
  if (typeof patch.name === "string") result.name = patch.name;
  if (typeof patch.description === "string") result.description = patch.description;
  if (Array.isArray(patch.tags)) result.tags = patch.tags.filter((t) => typeof t === "string");
  return result;
}

/** Reduce a plugin patch to the whitelisted service fields, dropping anything else. */
export function sanitizeServicePatch(
  patch: PluginServicePatch,
): Partial<Omit<ServiceDefinition, "id">> {
  const result: Partial<Omit<ServiceDefinition, "id">> = {};
  if (typeof patch.name === "string") result.name = patch.name;
  if (typeof patch.description === "string") result.description = patch.description;
  if (typeof patch.repositoryUrl === "string") result.repositoryUrl = patch.repositoryUrl;
  if (typeof patch.owner === "string") result.owner = patch.owner;
  if (Array.isArray(patch.technology)) {
    result.technology = patch.technology.filter((t) => typeof t === "string");
  }
  if (Array.isArray(patch.tags)) result.tags = patch.tags.filter((t) => typeof t === "string");
  return result;
}
