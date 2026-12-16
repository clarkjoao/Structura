import type { NodeTypes } from "@xyflow/react";
import type { NodeTypeDescriptor } from "./types";
import type { NodeHandleSpec } from "./handle-spec";
import type { Component, ComponentType } from "@/features/diagram";
import { COMPONENT_TYPE_UNKNOWN, isPluginComponentType } from "@/features/diagram/model";
import {
  allElements,
  elementDefaultSize,
  getElement,
  resolveElementCanvas,
  subscribeElements,
} from "@/features/elements/element.registry";
import type { ElementCanvasSlice, ElementDescriptor } from "@/features/elements/element.types";
import { LEGEND_NODE_TYPE } from "../../core/legendNode";
import { LegendNode } from "../LegendNode";
import { positionBlindNode } from "./positionBlindNode";

/**
 * Plugin-contributed React Flow descriptors only.
 *
 * Every built-in type lives on the element registry (F9). Plugins still splice
 * descriptors in here via `registerDescriptor` until they migrate onto
 * `elementRegistry` themselves.
 */
export const NODE_TYPE_REGISTRY: NodeTypeDescriptor[] = [];

/**
 * A registered element's canvas slice, seen as a `NodeTypeDescriptor`.
 *
 * Adapting rather than re-declaring keeps every existing reader — the node
 * builder, the handle-slot assignment, the `nodeTypes` map — working while
 * types move across one slice at a time. Cached by id so the adapted object
 * keeps a stable identity across renders, which the `nodeTypes` map and the
 * node memoisation both depend on.
 */
const adaptedDescriptors = new WeakMap<ElementCanvasSlice, NodeTypeDescriptor>();

function adaptElement(element: ElementDescriptor, canvas = element.canvas): NodeTypeDescriptor {
  const cached = adaptedDescriptors.get(canvas);
  if (cached) return cached;

  const adapted: NodeTypeDescriptor = {
    rfType: canvas.rfType,
    component: canvas.component,
    matches: (type) => type === element.id,
    zIndex: canvas.zIndex,
    connectable: canvas.connectable,
    handles: canvas.handles,
    canHaveParent: canvas.canHaveParent,
    canBeParent: canvas.canBeParent,
    acceptsChildren: canvas.acceptsChildren,
    collapsible: canvas.collapsible,
    tabOnCompactParent: canvas.tabOnCompactParent,
    buildData: canvas.buildData,
    buildStyle: canvas.buildStyle,
    // NodeTypeDescriptor still wants both dimensions; an element that leaves
    // its height to the content has none to give, and the legacy field has no
    // reader that would use it anyway.
    defaultSize: (() => {
      const size = elementDefaultSize(element);
      return size.height === undefined ? undefined : { width: size.width, height: size.height };
    })(),
    draggable: canvas.draggable,
    selectable: canvas.selectable,
    focusable: canvas.focusable,
    dragHandle: canvas.dragHandle,
  };

  adaptedDescriptors.set(canvas, adapted);
  return adapted;
}

function unknownDescriptor(): NodeTypeDescriptor {
  const fallback = getElement(COMPONENT_TYPE_UNKNOWN);
  if (!fallback) {
    throw new Error(
      `[node-types] The "unknown" element is not registered; cannot degrade an unmatched type.`,
    );
  }
  return adaptElement(fallback);
}

export function getDescriptor(type: ComponentType): NodeTypeDescriptor {
  const element = getElement(type);
  if (element) return adaptElement(element);

  if (isPluginComponentType(type)) {
    const contributed = NODE_TYPE_REGISTRY.find((d) => d.matches(type));
    if (contributed) return contributed;
    return unknownDescriptor();
  }

  // F9 / decision 4: an unrecognised built-in-shaped type is `unknown`, never
  // silently promoted to a C4 card.
  return unknownDescriptor();
}

/**
 * The handle set a component type declares.
 *
 * The one reader that matters is `buildEdgeHandleAssignments`, which picks the
 * slot an edge attaches to: asking the registry is what keeps the slot inside
 * what the node will render, for plugin types as much as for the built-in ones.
 */
export function handleSpecForType(type: ComponentType): NodeHandleSpec {
  return getDescriptor(type).handles;
}

/**
 * The handle set a component renders: its variant's, when its element draws
 * it another way, else its type's.
 */
export function handleSpecFor(comp: Component): NodeHandleSpec {
  return resolveNodeDescriptor(comp).handles;
}

export function resolveNodeDescriptor(comp: Component): NodeTypeDescriptor {
  // A registered element may render more than one way for the same type — a
  // panel that is a lane. The element says which; this used to be a hardcoded
  // swimlane branch right here.
  const element = getElement(comp.type);
  if (element) {
    const canvas = resolveElementCanvas(comp) ?? element.canvas;
    return adaptElement(element, canvas);
  }
  return getDescriptor(comp.type);
}

const listeners = new Set<() => void>();

function buildNodeTypes(): NodeTypes {
  const registered = allElements().flatMap((element) => [
    adaptElement(element),
    // A variant renders under its own React Flow type, so the map needs it too.
    ...(element.variants ?? []).map((variant) => adaptElement(element, variant.canvas)),
  ]);
  const descriptors = [...registered, ...NODE_TYPE_REGISTRY];
  return {
    ...(Object.fromEntries(
      descriptors
        .filter((d, i, arr) => arr.findIndex((x) => x.rfType === d.rfType) === i)
        .map((d) => [d.rfType, positionBlindNode(d.component)]),
    ) as NodeTypes),
    // Not an element: the generated legend both surfaces append to what they project.
    [LEGEND_NODE_TYPE]: positionBlindNode(LegendNode),
  };
}

let nodeTypesSnapshot: NodeTypes = buildNodeTypes();

// Elements may register after this module is evaluated (bootstrap order is not
// guaranteed), so the map is rebuilt when one appears.
subscribeElements(() => notifyRegistryChanged());

function notifyRegistryChanged(): void {
  nodeTypesSnapshot = buildNodeTypes();
  for (const listener of listeners) listener();
}

export function registerDescriptor(descriptor: NodeTypeDescriptor): void {
  if (NODE_TYPE_REGISTRY.some((d) => d.rfType === descriptor.rfType)) {
    throw new Error(
      `[node-types] A descriptor with rfType "${descriptor.rfType}" is already registered.`,
    );
  }

  NODE_TYPE_REGISTRY.push(descriptor);
  notifyRegistryChanged();
}

export function unregisterDescriptor(rfType: string): void {
  const index = NODE_TYPE_REGISTRY.findIndex((d) => d.rfType === rfType);
  if (index === -1) return;
  NODE_TYPE_REGISTRY.splice(index, 1);
  notifyRegistryChanged();
}

/** Subscribe to registry changes; returns unsubscribe. */
export function subscribeNodeTypes(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Current React Flow nodeTypes map; a new object identity after every registry change. */
export function getNodeTypesSnapshot(): NodeTypes {
  return nodeTypesSnapshot;
}
