import { current, isDraft, type Draft } from "immer";
import type { Component } from "../../model/diagram.types";
import type { ServiceDefinition } from "../../model/service.types";
import type { AppState } from "../store.types";
import { touchDiagram } from "./get-active-diagram";

export function copyServiceCoreFieldsToComponent(
  comp: Component,
  service: ServiceDefinition,
): void {
  comp.name = service.name;
  comp.description = service.description;
  comp.tags = service.tags?.length ? service.tags : undefined;
  if ("technology" in comp) {
    comp.technology = service.technology.length ? service.technology.join(", ") : undefined;
  }
}

export function mergeServiceExternalLinksIntoComponent(
  comp: Component,
  service: ServiceDefinition,
): void {
  if (!service.externalLinks?.length) return;
  const existing = new Set((comp.externalLinks ?? []).map((link) => link.url));
  const toAdd = service.externalLinks.filter((link) => !existing.has(link.url));
  if (toAdd.length) {
    comp.externalLinks = [...(comp.externalLinks ?? []), ...toAdd];
  }
}

function reconcileExternalLinksFromRegistry(
  comp: Component,
  previousServiceUrls: Set<string>,
  service: ServiceDefinition,
): void {
  const newServiceLinks = service.externalLinks ?? [];
  const newUrls = new Set(newServiceLinks.map((link) => link.url));

  let links = [...(comp.externalLinks ?? [])];
  links = links.filter((link) => !previousServiceUrls.has(link.url) || newUrls.has(link.url));

  const existing = new Set(links.map((link) => link.url));
  for (const serviceLink of newServiceLinks) {
    if (!existing.has(serviceLink.url)) {
      links.push({ ...serviceLink });
      existing.add(serviceLink.url);
    }
  }

  comp.externalLinks = links.length > 0 ? links : undefined;
}

export function syncLinkedComponentsFromRegistry(
  state: AppState,
  serviceId: string,
  service: ServiceDefinition,
  previousExternalLinkUrls: Set<string> | null,
  /** A diagram to leave alone, e.g. the one an undo has just restored itself. */
  skipDiagramId?: string,
): void {
  const apply = (comp: Component): boolean => {
    if (comp.serviceId !== serviceId) return false;
    copyServiceCoreFieldsToComponent(comp, service);
    if (previousExternalLinkUrls !== null) {
      reconcileExternalLinksFromRegistry(comp, previousExternalLinkUrls, service);
    }
    return true;
  };

  for (const diagram of Object.values(state.diagrams)) {
    if (diagram.id === skipDiagramId) continue;
    let touched = false;
    for (const comp of Object.values(diagram.snapshot.components)) {
      if (apply(comp)) touched = true;
    }
    for (const scene of Object.values(diagram.versions ?? {})) {
      for (const comp of Object.values(scene.addedComponents)) {
        if (apply(comp)) touched = true;
      }
    }
    if (touched) {
      touchDiagram(diagram);
    }
  }
}

/** What the registry held for a service: its definition, or `null` when it was not there. */
export type ServiceRegistryEntries = Record<string, ServiceDefinition | null>;

const toPlain = <T>(value: T): T => (isDraft(value) ? current(value as Draft<T>) : value);

/** The registry's present value for each id, in the shape an undo checkpoint stores. */
export function readServiceRegistry(
  state: AppState,
  ids: readonly string[],
): ServiceRegistryEntries {
  const entries: ServiceRegistryEntries = {};
  for (const id of ids) {
    const service = state.services[id];
    entries[id] = service ? toPlain(service) : null;
  }
  return entries;
}

/**
 * Puts the registry back to `saved` and returns what it held before, so the same swap undoes
 * itself (undo stores the redo side this way). A service that is still there has its linked
 * elements re-synced in every diagram but `skipDiagramId`, which the caller has restored from
 * its own checkpoint already; without it those would keep the other side's name and tags.
 */
export function swapServiceRegistry(
  state: AppState,
  saved: ServiceRegistryEntries,
  skipDiagramId?: string,
): ServiceRegistryEntries {
  const before = readServiceRegistry(state, Object.keys(saved));
  for (const [id, definition] of Object.entries(saved)) {
    const replaced = before[id];
    if (definition === null) {
      delete state.services[id];
      continue;
    }
    state.services[id] = definition;
    if (replaced) {
      const replacedUrls = new Set((replaced.externalLinks ?? []).map((link) => link.url));
      syncLinkedComponentsFromRegistry(state, id, state.services[id], replacedUrls, skipDiagramId);
    }
  }
  return before;
}
