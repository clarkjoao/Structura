import { current } from "immer";
import type { Component } from "../../model/diagram.types";
import type { ServiceDefinition } from "../../model/service.types";
import { generateId } from "../../utils/generate-id";
import type { AppState } from "../store.types";
import { normalizeSources } from "@/features/integrations/merge-utils";
import { getActiveDiagram, touchDiagram } from "../helpers/get-active-diagram";
import { pushHistory, pushHistoryCheckpoint } from "./history.slice";
import { STRUCTURAL_MUTATION_MARKER } from "../store.constants";

function patchTouchesLinkedComponentFields(patch: Partial<Omit<ServiceDefinition, "id">>): boolean {
  return (
    "name" in patch ||
    "description" in patch ||
    "tags" in patch ||
    "technology" in patch ||
    "externalLinks" in patch
  );
}

function copyServiceCoreFieldsToComponent(comp: Component, service: ServiceDefinition): void {
  comp.name = service.name;
  comp.description = service.description;
  comp.tags = service.tags?.length ? service.tags : undefined;
  if ("technology" in comp) {
    comp.technology = service.technology.length ? service.technology.join(", ") : undefined;
  }
}

function mergeServiceExternalLinksIntoComponent(comp: Component, service: ServiceDefinition): void {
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

function syncLinkedComponentsFromRegistry(
  state: AppState,
  serviceId: string,
  service: ServiceDefinition,
  previousExternalLinkUrls: Set<string> | null,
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

export const servicesSlice = (
  set: (fn: (state: AppState) => void) => void,
  _get: () => AppState,
) => ({
  // Demo seeds arrive on a fresh workspace during hydration (seedWorkspace.ts).
  services: {} as Record<string, ServiceDefinition>,

  addService: (service: Omit<ServiceDefinition, "id">): ServiceDefinition => {
    const svc: ServiceDefinition = {
      ...service,
      sources: normalizeSources(service),
      id: generateId("svc"),
    };
    set((state) => {
      state.services[svc.id] = svc;
    });
    return svc;
  },

  updateService: (id: string, patch: Partial<Omit<ServiceDefinition, "id">>) => {
    set((state) => {
      const svc = state.services[id];
      if (!svc) return;

      const shouldSyncDiagrams = patchTouchesLinkedComponentFields(patch);
      const previousExternalLinkUrls =
        shouldSyncDiagrams && "externalLinks" in patch
          ? new Set((svc.externalLinks ?? []).map((link) => link.url))
          : null;

      Object.assign(svc, patch);
      svc.sources = normalizeSources(svc);

      if (shouldSyncDiagrams) {
        syncLinkedComponentsFromRegistry(state, id, svc, previousExternalLinkUrls);
      }
    });
  },

  removeService: (id: string) => {
    set((state) => {
      const service = state.services[id];
      // A service already gone still has its dangling references cleared below.
      const removed = service ? { [id]: current(service) } : undefined;
      // The registry is workspace-wide, but undo history belongs to the open diagram (opening
      // another one clears it), so the checkpoint rides on that diagram and carries the
      // service: undoing puts the service back, and the restored serviceId resolves.
      const active = getActiveDiagram(state);
      if (active) pushHistoryCheckpoint(state, active, removed);
      delete state.services[id];
      Object.values(state.diagrams).forEach((entry) => {
        Object.values(entry.snapshot.components).forEach((c) => {
          if (c.serviceId === id) c.serviceId = undefined;
        });
        Object.values(entry.versions ?? {}).forEach((sc) => {
          Object.values(sc.addedComponents).forEach((c) => {
            if (c.serviceId === id) c.serviceId = undefined;
          });
        });
        touchDiagram(entry);
      });
    });
  },

  linkComponentToService: (componentId: string, serviceId: string | undefined) => {
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d) return;
      const sid = d.activeVersionId ?? null;
      const scene = sid && d.versions?.[sid] ? d.versions[sid] : null;
      const comp = scene?.addedComponents[componentId] ?? d.snapshot.components[componentId];
      if (!comp) return;

      const previousServiceId = comp.serviceId;

      // Clear inherited fields when switching to a different service
      if (
        previousServiceId !== undefined &&
        serviceId !== undefined &&
        previousServiceId !== serviceId
      ) {
        comp.tags = undefined;
        if ("technology" in comp) {
          (comp as { technology?: string }).technology = undefined;
        }
        comp.externalLinks = undefined;
      }

      pushHistory(state, STRUCTURAL_MUTATION_MARKER);
      comp.serviceId = serviceId;
      if (!serviceId) {
        touchDiagram(d);
        return;
      }

      const service = state.services[serviceId];
      if (!service) {
        touchDiagram(d);
        return;
      }

      copyServiceCoreFieldsToComponent(comp, service);
      mergeServiceExternalLinksIntoComponent(comp, service);
      touchDiagram(d);
    });
  },

  linkComponentToDiagram: (componentId: string, diagramId: string | undefined) => {
    set((state) => {
      const d = getActiveDiagram(state);
      if (!d) return;
      pushHistory(state, STRUCTURAL_MUTATION_MARKER);
      const sid = d.activeVersionId ?? null;
      const scene = sid && d.versions?.[sid] ? d.versions[sid] : null;
      const comp = scene?.addedComponents[componentId] ?? d.snapshot.components[componentId];
      if (!comp) {
        touchDiagram(d);
        return;
      }
      if (comp.type === "external-element") {
        comp.referenceDiagramId = diagramId ?? "";
      } else {
        comp.linkedDiagramId = diagramId;
      }
      touchDiagram(d);
    });
  },
});
