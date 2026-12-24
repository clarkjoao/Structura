import { describe, expect, it } from "vitest";
import type { Component, Connection, Diagram, VersionDiff } from "../model/diagram.types";
import {
  buildCompareComponentVisuals,
  buildCompareConnectionVisuals,
  collectBaseDescendantIds,
  baseConnectionsTouchingAny,
  computeMergePreview,
  diagramWithResolvedScene,
  exportFilenameSlug,
  isDiagramCompareMode,
  resolveCanvasSnapshot,
} from "./version.utils";

const comp = (id: string, parentId: string | null = null, name = id): Component =>
  ({ id, name, type: "system", description: "", parentId }) as Component;
const conn = (id: string, sourceId: string, targetId: string, extra = {}): Connection =>
  ({ id, sourceId, targetId, ...extra }) as Connection;

function version(id: string, over: Partial<VersionDiff> = {}): VersionDiff {
  return {
    id,
    name: id.toUpperCase(),
    color: `#${id}`,
    createdAt: 0,
    addedComponents: {},
    addedConnections: {},
    removedComponentIds: [],
    removedConnectionIds: [],
    nodeLayouts: {},
    ...over,
  };
}

function diagram(over: Partial<Diagram> = {}): Diagram {
  return {
    id: "d",
    name: "My Diagram: v2!",
    level: "context",
    createdAt: 0,
    updatedAt: 0,
    snapshot: {
      components: { base: comp("base"), other: comp("other") },
      connections: { c0: conn("c0", "base", "other") },
      flows: {},
      iconLibrary: {},
    },
    nodeLayouts: { base: { elementId: "base", x: 0, y: 0 } },
    edgeLayouts: {},
    viewport: { x: 0, y: 0, zoom: 1 },
    ...over,
  } as Diagram;
}

describe("compare visuals", () => {
  const d = diagram({
    versions: {
      a: version("a", {
        addedComponents: { onlyA: comp("onlyA"), shared: comp("shared") },
        modifiedComponents: { other: comp("other", null, "other-a") },
        addedConnections: { ca: conn("ca", "base", "onlyA") },
        removedComponentIds: [],
      }),
      b: version("b", {
        addedComponents: { onlyB: comp("onlyB"), shared: comp("shared") },
        addedConnections: { cb: conn("cb", "base", "onlyB"), cs: conn("cs", "base", "base") },
        removedComponentIds: ["base"],
        removedConnectionIds: ["c0"],
      }),
    },
  });

  it("fades what both Versions leave as the base and badges what either one changed", () => {
    const v = buildCompareComponentVisuals(d, "a", "b");
    expect(v.onlyA).toEqual({ opacity: 1, badgeA: { name: "A", color: "#a" } });
    expect(v.onlyB).toEqual({ opacity: 0.55, badgeB: { name: "B", color: "#b" } });
    expect(v.shared).toEqual({
      opacity: 1,
      badgeA: { name: "A", color: "#a" },
      badgeB: { name: "B", color: "#b" },
    });
    // replaced in A, untouched in B: counts as A's change
    expect(v.other?.badgeA).toBeDefined();
  });

  it("treats a base element removed by one Version as only present in the other", () => {
    const v = buildCompareComponentVisuals(d, "a", "b");
    // `base` is removed by B but still there in A
    expect(v.base).toEqual({ opacity: 1, badgeA: { name: "A", color: "#a" } });
  });

  it("applies the same rules to connections", () => {
    const v = buildCompareConnectionVisuals(d, "a", "b");
    expect(v.ca).toEqual({ opacity: 1, badgeA: { name: "A", color: "#a" } });
    expect(v.cb).toEqual({ opacity: 0.55, badgeB: { name: "B", color: "#b" } });
    // c0 is removed in B only, so it is only in A and A did not change it
    expect(v.c0).toEqual({ opacity: 1, badgeA: { name: "A", color: "#a" } });
  });

  it("fades elements untouched by both Versions", () => {
    const plain = diagram({ versions: { a: version("a"), b: version("b") } });
    expect(buildCompareComponentVisuals(plain, "a", "b").base).toEqual({ opacity: 0.25 });
    expect(buildCompareConnectionVisuals(plain, "a", "b").c0).toEqual({ opacity: 0.25 });
  });

  it("badges both sides when both Versions add the same connection id", () => {
    const both = diagram({
      versions: {
        a: version("a", { addedConnections: { x: conn("x", "base", "other") } }),
        b: version("b", { addedConnections: { x: conn("x", "base", "other") } }),
      },
    });
    expect(buildCompareConnectionVisuals(both, "a", "b").x?.badgeB?.name).toBe("B");
  });
});

describe("isDiagramCompareMode and resolveCanvasSnapshot", () => {
  const versions = {
    a: version("a", { addedComponents: { onlyA: comp("onlyA") } }),
    b: version("b"),
  };

  it("is compare mode only for two different, existing Versions", () => {
    expect(isDiagramCompareMode(null)).toBe(false);
    expect(isDiagramCompareMode(undefined)).toBe(false);
    expect(isDiagramCompareMode({ activeVersionId: "a", compareVersionId: "a", versions })).toBe(
      false,
    );
    expect(isDiagramCompareMode({ activeVersionId: "a", compareVersionId: "zz", versions })).toBe(
      false,
    );
    expect(isDiagramCompareMode({ activeVersionId: "a", compareVersionId: "b", versions })).toBe(
      true,
    );
  });

  it("merges both Versions on the canvas in compare mode and falls back to one otherwise", () => {
    const d = diagram({
      versions: {
        a: version("a", { addedComponents: { onlyA: comp("onlyA") } }),
        b: version("b", { addedComponents: { onlyB: comp("onlyB") } }),
      },
      activeVersionId: "a",
      compareVersionId: "b",
    });
    expect(Object.keys(resolveCanvasSnapshot(d).components).sort()).toEqual([
      "base",
      "onlyA",
      "onlyB",
      "other",
    ]);
    const single = resolveCanvasSnapshot({ ...d, compareVersionId: undefined });
    expect(Object.keys(single.components)).not.toContain("onlyB");
    expect(Object.keys(single.components)).toContain("onlyA");
  });
});

describe("diagramWithResolvedScene", () => {
  it("returns the diagram itself when no Version is active or the id is unknown", () => {
    const d = diagram({ versions: { a: version("a") } });
    expect(diagramWithResolvedScene(d)).toBe(d);
    const ghost = { ...d, activeVersionId: "ghost" };
    expect(diagramWithResolvedScene(ghost)).toBe(ghost);
  });

  it("bakes the active Version into the snapshot and drops the Version state", () => {
    const d = diagram({
      versions: {
        a: version("a", {
          addedComponents: { n: comp("n") },
          removedComponentIds: ["other"],
          nodeLayouts: { n: { elementId: "n", x: 5, y: 6 } },
        }),
      },
      activeVersionId: "a",
    });
    const r = diagramWithResolvedScene(d);
    expect(Object.keys(r.snapshot.components).sort()).toEqual(["base", "n"]);
    expect(r.nodeLayouts.n).toMatchObject({ x: 5, y: 6 });
    expect(r.activeVersionId).toBeUndefined();
    expect(r.versions).toBeUndefined();
    // the source is left untouched
    expect(Object.keys(d.snapshot.components)).toContain("other");
  });
});

describe("exportFilenameSlug", () => {
  it("lowercases, dashes spaces and strips punctuation", () => {
    expect(exportFilenameSlug(diagram())).toBe("my-diagram-v2");
  });

  it("appends the active Version's slug", () => {
    const d = diagram({
      versions: { a: version("a", { name: "Phase 2 (Draft)" }) },
      activeVersionId: "a",
    });
    expect(exportFilenameSlug(d)).toBe("my-diagram-v2-phase-2-draft");
  });

  it("ignores an active id with no matching Version", () => {
    expect(exportFilenameSlug(diagram({ activeVersionId: "gone" }))).toBe("my-diagram-v2");
  });
});

describe("base graph helpers", () => {
  it("collects a root and all of its descendants, once each", () => {
    const comps = {
      r: comp("r"),
      c1: comp("c1", "r"),
      c2: comp("c2", "r"),
      g: comp("g", "c1"),
      x: comp("x"),
    };
    expect(collectBaseDescendantIds(comps, "r").sort()).toEqual(["c1", "c2", "g", "r"]);
    expect(collectBaseDescendantIds(comps, "x")).toEqual(["x"]);
  });

  it("finds connections touching any of the ids on either end", () => {
    const conns = {
      a: conn("a", "p", "q"),
      b: conn("b", "q", "r"),
      c: conn("c", "s", "t"),
    };
    expect(baseConnectionsTouchingAny(conns, new Set(["p", "r"])).sort()).toEqual(["a", "b"]);
    expect(baseConnectionsTouchingAny(conns, new Set())).toEqual([]);
  });
});

describe("computeMergePreview conflicts", () => {
  it("reports a conflict with the base and with sibling Versions that add the same id", () => {
    const d = diagram({
      versions: {
        a: version("a", {
          addedComponents: { base: comp("base", null, "Base copy"), dup: comp("dup") },
          addedConnections: {
            k: conn("k", "base", "other", { label: "  calls " }),
            k2: conn("k2", "base", "other"),
          },
        }),
        b: version("b", {
          addedComponents: { dup: comp("dup") },
          addedConnections: { k: conn("k", "base", "other") },
        }),
      },
    });
    const p = computeMergePreview(d, "a");
    const ids = p.conflicts.map((c) => `${c.elementId}@${c.conflictingVersionId}`);
    expect(ids).toEqual(["base@__diagramBase__", "dup@b", "k@b"]);
    expect(p.conflicts.find((c) => c.elementId === "k")?.elementName).toBe("calls");
  });

  it("does not flag a base id the Version also removes", () => {
    const d = diagram({
      versions: {
        a: version("a", {
          addedComponents: { base: comp("base") },
          removedComponentIds: ["base"],
        }),
      },
    });
    expect(computeMergePreview(d, "a").conflicts).toEqual([]);
  });

  it("lists replacements only for elements still in the base", () => {
    const d = diagram({
      versions: {
        a: version("a", {
          modifiedComponents: { other: comp("other"), vanished: comp("vanished") },
          modifiedConnections: { c0: conn("c0", "base", "other"), cx: conn("cx", "a", "b") },
        }),
      },
    });
    const p = computeMergePreview(d, "a");
    expect(p.componentsToReplace.map((c) => c.id)).toEqual(["other"]);
    expect(p.connectionsToReplace.map((c) => c.id)).toEqual(["c0"]);
    // the vanished base element is a blocking conflict, not silently dropped
    expect(p.blocking).toContainEqual({
      id: "vanished",
      kind: "component",
      reason: "base-removed",
    });
  });

  it("throws for an unknown Version", () => {
    expect(() => computeMergePreview(diagram(), "nope")).toThrow(/nope/);
  });
});
