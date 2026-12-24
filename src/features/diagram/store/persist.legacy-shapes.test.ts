import { describe, expect, it } from "vitest";
import {
  PERSIST_KEY,
  PERSIST_SCHEMA_VERSION,
  buildPersistStoragePayload,
  createPersistConfig,
  mergePersistedState,
} from "./persist.config";
import type { DiagramStore } from "./store.types";

/**
 * Workspaces written by older builds must open in this one. Each case loads the shape an old build
 * wrote, runs it through `mergePersistedState` and asserts the shape the app reads.
 */

const current = {} as DiagramStore;

type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function load(state: Loose): Loose {
  return mergePersistedState(state, current) as unknown as Loose;
}

function diagram(over: Loose = {}): Loose {
  return {
    id: "d1",
    name: "D",
    updatedAt: 1234,
    snapshot: { components: {}, connections: {}, flows: {}, iconLibrary: {} },
    nodeLayouts: {},
    edgeLayouts: {},
    ...over,
  };
}

describe("mergePersistedState", () => {
  it("returns fresh session fields and skips every migration when nothing is stored", () => {
    const out = mergePersistedState(null, {
      clipboard: { x: 1 },
      past: [1],
    } as unknown as DiagramStore) as unknown as Loose;
    expect(out.clipboard).toEqual({ x: 1 });
    expect(out.past).toEqual([]);
    expect(out.future).toEqual([]);
    // no migrator ran: nothing was invented
    expect(out.services).toBeUndefined();
    expect(out.folders).toBeUndefined();
  });

  it("never carries undo history, clipboard or flow sessions in from storage", () => {
    const out = load({
      past: [{}],
      future: [{}],
      _flowSession: { a: 1 },
      diagrams: {},
    });
    expect(out.past).toEqual([]);
    expect(out.future).toEqual([]);
    expect(out._flowSession).toBeNull();
    expect(out.clipboard).toBeNull();
    expect(out.services).toEqual({});
    expect(out.folders).toEqual({});
    expect(out.userTemplates).toEqual({});
  });

  it("gives a service the sources its legacy single source implies", () => {
    const out = load({
      diagrams: {},
      services: {
        gh: { id: "gh", source: "github", sourceId: "org/repo" },
        none: { id: "none" },
        kept: { id: "kept", source: "github", sources: [{ type: "gitlab", sourceId: "x" }] },
      },
    });
    expect(out.services.gh.sources).toEqual([{ type: "github", sourceId: "org/repo" }]);
    expect(out.services.none.sources).toEqual([{ type: "manual" }]);
    expect(out.services.kept.sources).toEqual([{ type: "gitlab", sourceId: "x" }]);
  });

  it("adopts the legacy services key only when there are no services yet, and always drops it", () => {
    const adopted = load({ diagrams: {}, serviceRegistry: { a: { id: "a" } } });
    expect(Object.keys(adopted.services)).toEqual(["a"]);
    expect(adopted.serviceRegistry).toBeUndefined();

    const kept = load({
      diagrams: {},
      services: { b: { id: "b" } },
      serviceCatalog: { a: { id: "a" } },
    });
    expect(Object.keys(kept.services)).toEqual(["b"]);
    expect(kept.serviceCatalog).toBeUndefined();

    const bogus = load({ diagrams: {}, serviceCatalog: [1, 2] });
    expect(bogus.services).toEqual({});
  });

  it("backfills createdAt from updatedAt without overwriting one that exists", () => {
    const out = load({
      diagrams: {
        old: diagram({ id: "old", updatedAt: 99 }),
        fresh: diagram({ id: "fresh", updatedAt: 99, createdAt: 5 }),
      },
    });
    expect(out.diagrams.old.createdAt).toBe(99);
    expect(out.diagrams.fresh.createdAt).toBe(5);
  });

  it("turns an array of node layouts into a record keyed by element id", () => {
    const out = load({
      diagrams: {
        d1: diagram({
          nodeLayouts: [
            { elementId: "a", x: 1, y: 2 },
            { elementId: "b", x: 3, y: 4 },
          ],
        }),
      },
    });
    expect(out.diagrams.d1.nodeLayouts).toEqual({
      a: { elementId: "a", x: 1, y: 2 },
      b: { elementId: "b", x: 3, y: 4 },
    });
  });

  it("turns an array of edge layouts into a record and then into control points", () => {
    const out = load({
      diagrams: {
        d1: diagram({
          edgeLayouts: [
            { connectionId: "c1", waypoints: [{ x: 1, y: 2 }], labelOffset: 0.3 },
            { connectionId: "c2", waypoints: [] },
          ],
        }),
      },
    });
    const layouts = out.diagrams.d1.edgeLayouts;
    expect(layouts.c1.waypoints).toBeUndefined();
    expect(layouts.c1.points).toHaveLength(1);
    expect(layouts.c1.points[0]).toMatchObject({ x: 1, y: 2 });
    expect(layouts.c1.labelOffset).toBe(0.3);
    expect("labelOffset" in layouts.c2).toBe(false);
  });

  it("replaces a garbage edgeLayouts value with an empty record", () => {
    expect(
      load({ diagrams: { d1: diagram({ edgeLayouts: "nope" }) } }).diagrams.d1.edgeLayouts,
    ).toEqual({});
    const missing = diagram();
    delete missing.edgeLayouts;
    expect(load({ diagrams: { d1: missing } }).diagrams.d1.edgeLayouts).toEqual({});
  });

  it("folds loose connection style fields into `style`, letting an existing style win", () => {
    const out = load({
      diagrams: {
        d1: diagram({
          snapshot: {
            components: {},
            flows: {},
            iconLibrary: {},
            connections: {
              c1: {
                id: "c1",
                edgeStyle: "step",
                strokeWidth: 3,
                animated: true,
                style: { strokeWidth: 5 },
              },
              c2: { id: "c2", label: "untouched" },
            },
          },
        }),
      },
    });
    const c1 = out.diagrams.d1.snapshot.connections.c1;
    expect(c1.style).toMatchObject({ edgeStyle: "step", animated: true, strokeWidth: 5 });
    for (const key of [
      "edgeStyle",
      "strokeStyle",
      "strokeWidth",
      "markerEnd",
      "markerStart",
      "animated",
    ]) {
      expect(key in c1).toBe(false);
    }
    expect(out.diagrams.d1.snapshot.connections.c2).toEqual({ id: "c2", label: "untouched" });
  });

  it("moves component width/height into the layout, keeping a size the layout already has", () => {
    const out = load({
      diagrams: {
        d1: diagram({
          snapshot: {
            connections: {},
            flows: {},
            iconLibrary: {},
            components: {
              a: { id: "a", type: "system", width: 100, height: 50 },
              b: { id: "b", type: "system", width: 100, height: 50 },
              orphan: { id: "orphan", type: "system", width: 7 },
            },
          },
          nodeLayouts: {
            a: { elementId: "a", x: 0, y: 0 },
            b: { elementId: "b", x: 0, y: 0, width: 999 },
          },
        }),
      },
    });
    const { components } = out.diagrams.d1.snapshot;
    expect(out.diagrams.d1.nodeLayouts.a).toMatchObject({ width: 100, height: 50 });
    expect(out.diagrams.d1.nodeLayouts.b).toMatchObject({ width: 999, height: 50 });
    for (const id of ["a", "b", "orphan"]) {
      expect("width" in components[id]).toBe(false);
      expect("height" in components[id]).toBe(false);
    }
    // no layout to take it: the size is dropped rather than left to mislead
    expect(out.diagrams.d1.nodeLayouts.orphan).toBeUndefined();
  });

  it("adds an empty icon library and reads svgContent icons as svg sources", () => {
    const withLib = diagram();
    withLib.snapshot = {
      components: {},
      connections: {},
      flows: {},
      iconLibrary: {
        ok: { id: "ok", name: "Ok", svgContent: "<svg/>", createdAt: 5, usageCount: 2 },
        junk: { svgContent: "<svg>j</svg>", createdAt: "x", usageCount: -1 },
        empty: { svgContent: "", id: "empty" },
        migrated: {
          id: "migrated",
          source: { kind: "svg", svgContent: "<svg/>" },
          svgContent: "<svg/>",
        },
      },
    };
    const noLib = diagram();
    delete noLib.snapshot.iconLibrary;
    noLib.snapshot.components = { a: { id: "a", type: "system" } };

    const out = load({ diagrams: { withLib, noLib } });
    // icons are then moved to the global store, leaving the diagram's library empty
    expect(out.diagrams.withLib.snapshot.iconLibrary).toEqual({});
    expect(out.diagrams.noLib.snapshot.iconLibrary).toEqual({});
    expect("customIconId" in out.diagrams.noLib.snapshot.components.a).toBe(true);
  });

  it("is a no-op for a second pass over already migrated data", () => {
    const first = load({
      diagrams: {
        d1: diagram({
          nodeLayouts: [{ elementId: "a", x: 1, y: 2 }],
        }),
      },
      services: { s: { id: "s", source: "github", sourceId: "o/r" } },
    });
    const snapshot = JSON.parse(JSON.stringify(first));
    const second = load(first);
    expect(JSON.parse(JSON.stringify(second))).toEqual(snapshot);
  });
});

describe("buildPersistStoragePayload", () => {
  it("persists only the workspace, stamped with the schema version", () => {
    const payload = buildPersistStoragePayload({
      diagrams: { a: 1 },
      folders: { f: 1 },
      userTemplates: { t: 1 },
      services: { s: 1 },
      activeDiagramId: "a",
      past: [1, 2, 3],
      clipboard: { secret: true },
    } as unknown as DiagramStore);
    expect(payload.version).toBe(PERSIST_SCHEMA_VERSION);
    expect(Object.keys(payload.state).sort()).toEqual([
      "activeDiagramId",
      "diagrams",
      "folders",
      "services",
      "userTemplates",
    ]);
  });
});

describe("createPersistConfig", () => {
  const port = {
    getItem: async () => null,
    setItem: async () => undefined,
    removeItem: async () => undefined,
    save: async () => undefined,
    load: async () => null,
    delete: async () => undefined,
    keys: async () => [],
    length: async () => 0,
  };

  it("keeps the store key and version, and reports hydration with or without an error", () => {
    const seen: unknown[] = [];
    const config = createPersistConfig(port as never, { onRehydrated: (e) => seen.push(e) });
    expect(config.name).toBe(PERSIST_KEY);
    expect(config.version).toBe(PERSIST_SCHEMA_VERSION);
    const done = config.onRehydrateStorage();
    done(undefined, undefined);
    done(undefined, new Error("boom"));
    expect(seen).toHaveLength(2);
    expect(seen[0]).toBeUndefined();
    expect((seen[1] as Error).message).toBe("boom");
  });

  it("only upgrades edge layouts that predate the record and control-point formats", () => {
    const config = createPersistConfig(port as never);
    const legacy = () => ({
      diagrams: {
        d: { edgeLayouts: [{ connectionId: "c", waypoints: [{ x: 1, y: 1 }] }] },
      },
    });

    const v4 = config.migrate(legacy(), 4) as unknown as Loose;
    expect(v4.diagrams.d.edgeLayouts.c.points).toHaveLength(1);

    const v5 = config.migrate(
      { diagrams: { d: { edgeLayouts: { c: { waypoints: [{ x: 1, y: 1 }] } } } } },
      5,
    ) as unknown as Loose;
    expect(v5.diagrams.d.edgeLayouts.c.points).toHaveLength(1);

    const v6 = { diagrams: { d: { edgeLayouts: { c: { waypoints: [{ x: 1, y: 1 }] } } } } };
    expect(
      (config.migrate(v6, 6) as unknown as Loose).diagrams.d.edgeLayouts.c.waypoints,
    ).toBeDefined();
  });

  it("returns the state untouched when the stored version is not a number", () => {
    const config = createPersistConfig(port as never);
    const state = { diagrams: {} };
    expect(config.migrate(state, undefined as never)).toBe(state);
  });

  it("applies the fresh workspace only when nothing was stored", async () => {
    const seeds = { diagrams: { demo: { id: "demo" } }, activeDiagramId: "demo" };
    const config = createPersistConfig(port as never, {
      loadFreshWorkspace: async () => seeds as never,
    });
    expect(await config.storage?.getItem(PERSIST_KEY)).toBeNull();
    const merged = config.merge(undefined, {} as DiagramStore) as unknown as Loose;
    expect(merged.activeDiagramId).toBe("demo");
    // the seeds are consumed: a second merge is back to the plain state
    const again = config.merge(undefined, {} as DiagramStore) as unknown as Loose;
    expect(again.activeDiagramId).toBeUndefined();
  });
});
