import type { Diagram } from "../model/diagram.types";
import type { ExternalElementComponent } from "../model/component.types";

/**
 * What an external element's reference points at right now.
 *
 * - `unlinked`: no diagram chosen yet (not a fault, the node is just not set up).
 * - `ok`: the diagram exists, and the element in it too when one is named.
 * - `missing-diagram`: the diagram was deleted (or is not in the workspace).
 * - `missing-element`: the diagram exists but the component it named is gone.
 *
 * Derived on every read, never stored: restoring a deleted diagram, or undoing the
 * deletion of the target element, heals the reference with nothing to repair.
 */
export type ExternalReferenceStatus = "unlinked" | "ok" | "missing-diagram" | "missing-element";

export function isBrokenReference(status: ExternalReferenceStatus): boolean {
  return status === "missing-diagram" || status === "missing-element";
}

/**
 * @param lookup The live diagrams of the workspace by id. A deleted diagram is not in it.
 * @example
 * resolveExternalReference(node, (id) => state.diagrams[id]); // "missing-diagram"
 */
export function resolveExternalReference(
  component: Pick<ExternalElementComponent, "referenceDiagramId" | "linkedElementId">,
  lookup: (diagramId: string) => Pick<Diagram, "snapshot"> | undefined,
): ExternalReferenceStatus {
  if (!component.referenceDiagramId) return "unlinked";
  const target = lookup(component.referenceDiagramId);
  if (!target) return "missing-diagram";
  if (component.linkedElementId && !target.snapshot.components[component.linkedElementId]) {
    return "missing-element";
  }
  return "ok";
}
