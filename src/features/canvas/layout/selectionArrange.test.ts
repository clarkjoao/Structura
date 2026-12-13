import { describe, expect, it } from "vitest";
import type { Component } from "@/features/diagram/model/component.types";
import type { Connection } from "@/features/diagram/model/connection.types";
import type { NodeLayout } from "@/features/diagram/model/layout.types";
import { planSelectionArrange } from "./selectionArrange";

const comp = (id: string, extra: Partial<Component> = {}) =>
  ({ id, name: id, description: "", type: "service", parentId: null, ...extra }) as Component;
const conn = (id: string, sourceId: string, targetId: string) =>
  ({ id, sourceId, targetId, label: "" }) as unknown as Connection;
const at = (elementId: string, x: number, y: number): NodeLayout => ({ elementId, x, y });

const components = {
  a: comp("a"),
  b: comp("b"),
  c: comp("c"),
  other: comp("other"),
};
const nodeLayouts = {
  a: at("a", 500, 600),
  b: at("b", 900, 900),
  c: at("c", 700, 1200),
  other: at("other", 0, 0),
};
const connections = [conn("ab", "a", "b"), conn("bc", "b", "c"), conn("ao", "a", "other")];

describe("planSelectionArrange", () => {
  it("refuses a selection of fewer than two elements", async () => {
    expect(
      await planSelectionArrange({ components, connections, nodeLayouts, selectedIds: ["a"] }),
    ).toBe("tooFew");
  });

  it("refuses elements that live in different containers", async () => {
    const nested = { ...components, c: comp("c", { parentId: "other" }) };
    expect(
      await planSelectionArrange({
        components: nested,
        connections,
        nodeLayouts,
        selectedIds: ["a", "c"],
      }),
    ).toBe("mixedParents");
  });

  it("arranges only the selection, anchored at its own top-left, and names the edges that leave it", async () => {
    const out = await planSelectionArrange({
      components,
      connections,
      nodeLayouts,
      selectedIds: ["a", "b", "c"],
    });
    if (typeof out === "string") throw new Error(out);
    const ids = out.plan.layouts.map((layout) => layout.elementId).sort();
    expect(ids).toEqual(["a", "b", "c"]);
    const xs = out.plan.layouts.map((layout) => layout.x);
    const ys = out.plan.layouts.map((layout) => layout.y);
    expect(Math.min(...xs)).toBe(500);
    expect(Math.min(...ys)).toBe(600);
    expect(out.edgesLeaving).toEqual(["ao"]);
    expect([...out.movedIds].sort()).toEqual(["a", "b", "c"]);
  });

  it("slides the block below what it would land on", async () => {
    const crowded = { ...nodeLayouts, other: at("other", 500, 600) };
    const out = await planSelectionArrange({
      components,
      connections,
      nodeLayouts: crowded,
      selectedIds: ["a", "b", "c"],
    });
    if (typeof out === "string") throw new Error(out);
    expect(Math.min(...out.plan.layouts.map((layout) => layout.y))).toBeGreaterThan(600);
  });
});
