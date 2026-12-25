import { describe, expect, it } from "vitest";
import { mergePersistedState } from "./persist.config";
import type { DiagramStore } from "./store.types";
import type { Component } from "../model/diagram.types";

/**
 * Schema migration tests for the renames / unifications shipped
 * under feat/glossary:
 *
 *   v6 -> v7: ComponentType "processos" -> "process-node"
 *   v7 -> v8: state.serviceRegistry -> state.services
 *   v9 -> v10: ExternalElementComponent.linkedDiagramId ->
 *              referenceDiagramId
 *   v10 -> v11: Component.registryServiceId -> serviceId
 *   v11 -> v12: Diagram.folderId pointing at a folder the workspace does
 *               not have is cleared, so the diagram lands at the root
 *   v13 -> v14: state.serviceCatalog -> state.services
 *   v14 -> v15: diagram.scenes -> diagram.versions
 *
 * Each test loads a v-shape fixture, runs `mergePersistedState`, and
 * asserts the post-migration shape. The migration is idempotent:
 * loading an already-migrated state is a no-op.
 */

function makeStateWithComponents(components: Record<string, Component>): Partial<DiagramStore> {
  return {
    diagrams: {
      d1: {
        snapshot: { components },
        versions: {},
      } as never,
    },
  } as Partial<DiagramStore>;
}

function getComponent(state: Partial<DiagramStore>, id: string): Record<string, unknown> {
  return (
    state.diagrams as unknown as Record<
      string,
      { snapshot: { components: Record<string, Record<string, unknown>> } }
    >
  ).d1.snapshot.components[id];
}

describe("v6 -> v7: ComponentType processos -> process-node", () => {
  it("converts a flow-node type to process-node", () => {
    const state = makeStateWithComponents({
      c1: { type: "flow-node" } as unknown as Component,
    });
    const next = mergePersistedState(state, {} as DiagramStore);
    expect(getComponent(next, "c1").type).toBe("process-node");
  });

  it("converts a processos type to process-node", () => {
    const state = makeStateWithComponents({
      c1: { type: "processos" } as unknown as Component,
    });
    const next = mergePersistedState(state, {} as DiagramStore);
    expect(getComponent(next, "c1").type).toBe("process-node");
  });

  it("leaves other types untouched", () => {
    const state = makeStateWithComponents({
      c1: { type: "person" } as unknown as Component,
      c2: { type: "system" } as unknown as Component,
      c3: { type: "panel" } as unknown as Component,
    });
    const next = mergePersistedState(state, {} as DiagramStore);
    expect(getComponent(next, "c1").type).toBe("person");
    expect(getComponent(next, "c2").type).toBe("system");
    expect(getComponent(next, "c3").type).toBe("panel");
  });

  it("is idempotent: process-node stays process-node", () => {
    const state = makeStateWithComponents({
      c1: { type: "process-node" } as unknown as Component,
    });
    const next = mergePersistedState(state, {} as DiagramStore);
    expect(getComponent(next, "c1").type).toBe("process-node");
  });
});

describe("v7 -> v8: serviceRegistry -> services", () => {
  it("copies serviceRegistry to services and drops the legacy key", () => {
    const state = {
      diagrams: {},
      serviceRegistry: {
        "svc-a": { id: "svc-a", name: "A" },
        "svc-b": { id: "svc-b", name: "B" },
      },
    } as unknown as Partial<DiagramStore>;
    const next = mergePersistedState(state, {} as DiagramStore);
    const catalog = (next as unknown as { services: Record<string, { name: string }> }).services;
    expect(catalog["svc-a"]?.name).toBe("A");
    expect(catalog["svc-b"]?.name).toBe("B");
    expect((next as unknown as { serviceRegistry?: unknown }).serviceRegistry).toBeUndefined();
  });

  it("fixes the latent bug: when serviceRegistry is migrated, the legacy key must be dropped (not services)", () => {
    // This is a regression test for the v7 -> v8 migration that had
    // `delete record.services` instead of `delete record.serviceRegistry`.
    // Without the fix, the first save after the migration would have left
    // a stale `serviceRegistry` key. The migration is fixed in persist.config.ts;
    // this test guards against re-introducing the typo.
    const state = {
      diagrams: {},
      serviceRegistry: {
        "svc-a": { id: "svc-a", name: "A" },
      },
    } as unknown as Partial<DiagramStore>;
    const next = mergePersistedState(state, {} as DiagramStore);
    expect((next as unknown as { serviceRegistry?: unknown }).serviceRegistry).toBeUndefined();
  });

  it("is idempotent: services stays services", () => {
    const state = {
      diagrams: {},
      services: {
        "svc-a": { id: "svc-a", name: "A" },
      },
    } as unknown as Partial<DiagramStore>;
    const next = mergePersistedState(state, {} as DiagramStore);
    const catalog = (next as unknown as { services: Record<string, { name: string }> }).services;
    expect(catalog["svc-a"]?.name).toBe("A");
  });
});

describe("v13 -> v14: serviceCatalog -> services", () => {
  it("copies serviceCatalog to services and drops the legacy key", () => {
    const state = {
      diagrams: {},
      serviceCatalog: {
        "svc-a": { id: "svc-a", name: "A" },
        "svc-b": { id: "svc-b", name: "B" },
      },
    } as unknown as Partial<DiagramStore>;
    const next = mergePersistedState(state, {} as DiagramStore);
    const services = (next as unknown as { services: Record<string, { name: string }> }).services;
    expect(services["svc-a"]?.name).toBe("A");
    expect(services["svc-b"]?.name).toBe("B");
    expect((next as unknown as { serviceCatalog?: unknown }).serviceCatalog).toBeUndefined();
  });

  it("drops the legacy key even when services already has content", () => {
    const state = {
      diagrams: {},
      services: {
        "svc-keep": { id: "svc-keep", name: "Keep" },
      },
      serviceCatalog: {
        "svc-old": { id: "svc-old", name: "Old" },
      },
    } as unknown as Partial<DiagramStore>;
    const next = mergePersistedState(state, {} as DiagramStore);
    const services = (next as unknown as { services: Record<string, { name: string }> }).services;
    expect(services["svc-keep"]?.name).toBe("Keep");
    expect(services["svc-old"]).toBeUndefined();
    expect((next as unknown as { serviceCatalog?: unknown }).serviceCatalog).toBeUndefined();
  });
});

describe("v14 -> v15: scenes -> versions", () => {
  it("renames scenes / activeSceneId / compareSceneId on each diagram", () => {
    const state = {
      diagrams: {
        d1: {
          id: "d1",
          snapshot: { components: {}, connections: {} },
          scenes: {
            s1: { id: "s1", name: "TO-BE", addedComponents: {}, addedConnections: {} },
          },
          activeSceneId: "s1",
          compareSceneId: null,
        },
      },
    } as unknown as Partial<DiagramStore>;
    const next = mergePersistedState(state, {} as DiagramStore);
    const d1 = (
      next as unknown as {
        diagrams: Record<
          string,
          {
            versions?: Record<string, { name: string }>;
            activeVersionId?: string | null;
            compareVersionId?: string | null;
            scenes?: unknown;
            activeSceneId?: unknown;
            compareSceneId?: unknown;
          }
        >;
      }
    ).diagrams.d1;
    expect(d1.versions?.["s1"]?.name).toBe("TO-BE");
    expect(d1.activeVersionId).toBe("s1");
    expect(d1.compareVersionId).toBeNull();
    expect(d1.scenes).toBeUndefined();
    expect(d1.activeSceneId).toBeUndefined();
    expect(d1.compareSceneId).toBeUndefined();
  });

  it("is idempotent when versions already present", () => {
    const state = {
      diagrams: {
        d1: {
          id: "d1",
          snapshot: { components: {}, connections: {} },
          versions: {
            v1: { id: "v1", name: "Keep", addedComponents: {}, addedConnections: {} },
          },
          activeVersionId: "v1",
        },
      },
    } as unknown as Partial<DiagramStore>;
    const next = mergePersistedState(state, {} as DiagramStore);
    const d1 = (
      next as unknown as {
        diagrams: Record<string, { versions?: Record<string, { name: string }> }>;
      }
    ).diagrams.d1;
    expect(d1.versions?.["v1"]?.name).toBe("Keep");
  });
});

describe("v9 -> v10: ExternalElementComponent.linkedDiagramId -> referenceDiagramId", () => {
  it("renames linkedDiagramId to referenceDiagramId on external elements", () => {
    const state = makeStateWithComponents({
      e1: { type: "external-element", linkedDiagramId: "diag-target" } as unknown as Component,
    });
    const next = mergePersistedState(state, {} as DiagramStore);
    const e1 = getComponent(next, "e1");
    expect(e1.referenceDiagramId).toBe("diag-target");
    expect(e1.linkedDiagramId).toBeUndefined();
  });

  it("leaves BaseComponent.linkedDiagramId untouched (C4 drill-down)", () => {
    const state = makeStateWithComponents({
      c1: { type: "container", linkedDiagramId: "diag-drill-down" } as unknown as Component,
    });
    const next = mergePersistedState(state, {} as DiagramStore);
    const c1 = getComponent(next, "c1");
    expect(c1.linkedDiagramId).toBe("diag-drill-down");
    expect(c1.referenceDiagramId).toBeUndefined();
  });

  it("is idempotent: referenceDiagramId stays referenceDiagramId", () => {
    const state = makeStateWithComponents({
      e1: { type: "external-element", referenceDiagramId: "diag-target" } as unknown as Component,
    });
    const next = mergePersistedState(state, {} as DiagramStore);
    const e1 = getComponent(next, "e1");
    expect(e1.referenceDiagramId).toBe("diag-target");
    expect(e1.linkedDiagramId).toBeUndefined();
  });

  it("also migrates scene components", () => {
    const state = {
      diagrams: {
        d1: {
          snapshot: { components: {} },
          versions: {
            s1: {
              addedComponents: {
                e1: {
                  type: "external-element",
                  linkedDiagramId: "diag-target",
                },
              },
            },
          },
        } as never,
      },
    } as Partial<DiagramStore>;
    const next = mergePersistedState(state, {} as DiagramStore);
    const e1 = (
      next.diagrams as unknown as Record<
        string,
        {
          versions: Record<
            string,
            {
              addedComponents: Record<
                string,
                { referenceDiagramId?: string; linkedDiagramId?: string }
              >;
            }
          >;
        }
      >
    ).d1.versions.s1.addedComponents.e1;
    expect(e1.referenceDiagramId).toBe("diag-target");
    expect(e1.linkedDiagramId).toBeUndefined();
  });
});

describe("v10 -> v11: Component.registryServiceId -> serviceId", () => {
  it("migrates a Component with only registryServiceId", () => {
    const state = makeStateWithComponents({
      c1: { type: "container", registryServiceId: "svc-a" } as unknown as Component,
    });
    const next = mergePersistedState(state, {} as DiagramStore);
    const c1 = getComponent(next, "c1");
    expect(c1.serviceId).toBe("svc-a");
    expect(c1.registryServiceId).toBeUndefined();
  });

  it("leaves a Component with only serviceId untouched", () => {
    const state = makeStateWithComponents({
      c1: { type: "container", serviceId: "svc-a" } as unknown as Component,
    });
    const next = mergePersistedState(state, {} as DiagramStore);
    const c1 = getComponent(next, "c1");
    expect(c1.serviceId).toBe("svc-a");
    expect(c1.registryServiceId).toBeUndefined();
  });

  it("drops the legacy field when both serviceId and registryServiceId are set; keeps serviceId", () => {
    const state = makeStateWithComponents({
      c1: {
        type: "container",
        serviceId: "svc-canonical",
        registryServiceId: "svc-legacy",
      } as unknown as Component,
    });
    const next = mergePersistedState(state, {} as DiagramStore);
    const c1 = getComponent(next, "c1");
    expect(c1.serviceId).toBe("svc-canonical");
    expect(c1.registryServiceId).toBeUndefined();
  });

  it("does nothing when neither field is set", () => {
    const state = makeStateWithComponents({
      c1: { type: "container" } as unknown as Component,
    });
    const next = mergePersistedState(state, {} as DiagramStore);
    const c1 = getComponent(next, "c1");
    expect(c1.serviceId).toBeUndefined();
    expect(c1.registryServiceId).toBeUndefined();
  });

  it("is idempotent: registryServiceId absent on v11 state is a no-op", () => {
    const state = makeStateWithComponents({
      c1: { type: "container", serviceId: "svc-a" } as unknown as Component,
    });
    const next = mergePersistedState(state, {} as DiagramStore);
    const c1 = getComponent(next, "c1");
    expect(c1.serviceId).toBe("svc-a");
    expect(c1.registryServiceId).toBeUndefined();
  });

  it("regression: components created via template instancing with registryServiceId are now linked to the service", () => {
    // Before the unification, a Component created via the custom-component
    // template instancing path was written with registryServiceId, but
    // linkComponentToService only read serviceId. The result was that
    // the link action silently missed the value and the user had to
    // re-link manually. After the unification, the legacy field is
    // migrated to serviceId, so the link action finds the value.
    const state = makeStateWithComponents({
      c1: { type: "container", registryServiceId: "svc-template" } as unknown as Component,
    });
    const next = mergePersistedState(state, {} as DiagramStore);
    const c1 = getComponent(next, "c1");
    // The serviceId field is now populated from the legacy value.
    expect(c1.serviceId).toBe("svc-template");
  });
});

describe("v11 -> v12: orphaned Diagram.folderId is cleared", () => {
  function makeStateWithFolders(
    diagrams: Record<string, { folderId?: string | null }>,
    folders: Record<string, { id: string }>,
  ): Partial<DiagramStore> {
    return {
      diagrams: Object.fromEntries(
        Object.entries(diagrams).map(([id, diagram]) => [
          id,
          { ...diagram, snapshot: { components: {} }, versions: {} } as never,
        ]),
      ),
      folders: folders as never,
    } as Partial<DiagramStore>;
  }

  function getDiagram(state: Partial<DiagramStore>, id: string): Record<string, unknown> {
    return (state.diagrams as unknown as Record<string, Record<string, unknown>>)[id];
  }

  it("clears a folderId that no folder resolves", () => {
    const state = makeStateWithFolders({ d1: { folderId: "gone" } }, {});
    const next = mergePersistedState(state, {} as DiagramStore);
    expect(getDiagram(next, "d1").folderId).toBeUndefined();
  });

  it("keeps a folderId that resolves", () => {
    const state = makeStateWithFolders({ d1: { folderId: "team" } }, { team: { id: "team" } });
    const next = mergePersistedState(state, {} as DiagramStore);
    expect(getDiagram(next, "d1").folderId).toBe("team");
  });

  it("is idempotent", () => {
    const state = makeStateWithFolders({ d1: { folderId: "gone" } }, {});
    const once = mergePersistedState(state, {} as DiagramStore);
    const twice = mergePersistedState(once, {} as DiagramStore);
    expect(getDiagram(twice, "d1").folderId).toBeUndefined();
  });

  it("regression: an imported diagram is visible at the root instead of vanishing", () => {
    // Importing a JSON exported from another workspace used to keep the source
    // folderId. The dashboard and the sidebar both list diagrams by exact
    // folderId match, so the diagram rendered neither at the root nor in a
    // folder — it simply disappeared after the import navigated away.
    const state = makeStateWithFolders(
      { imported: { folderId: "folder-from-another-workspace" }, local: { folderId: "team" } },
      { team: { id: "team" } },
    );
    const next = mergePersistedState(state, {} as DiagramStore);
    expect(getDiagram(next, "imported").folderId).toBeUndefined();
    expect(getDiagram(next, "local").folderId).toBe("team");
  });
});

describe("v16 -> v17: code-level elements", () => {
  it("gives a code-element without a kind or members a class with no members", () => {
    const state = makeStateWithComponents({
      c1: { id: "c1", type: "code-element", name: "Repo" } as unknown as Component,
    });
    const next = mergePersistedState(state, {} as DiagramStore);
    expect(getComponent(next, "c1").codeKind).toBe("class");
    expect(getComponent(next, "c1").members).toEqual([]);
  });

  it("keeps a valid kind and its members, and is idempotent", () => {
    const state = makeStateWithComponents({
      c1: {
        id: "c1",
        type: "code-element",
        name: "Repo",
        codeKind: "interface",
        members: [{ id: "m1", text: "+ save(): void" }],
      } as unknown as Component,
    });
    const once = mergePersistedState(state, {} as DiagramStore);
    const twice = mergePersistedState(once, {} as DiagramStore);
    expect(getComponent(twice, "c1").codeKind).toBe("interface");
    expect(getComponent(twice, "c1").members).toEqual([{ id: "m1", text: "+ save(): void" }]);
  });
});
