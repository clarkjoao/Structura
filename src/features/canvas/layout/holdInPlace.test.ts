import { describe, expect, it } from "vitest";
import type { Component } from "@/features/diagram/model/component.types";
import type { AppliedLayout } from "./applyLayout";
import type { LayoutGraph, LayoutResult } from "./contract";
import { heldIds, holdInPlace, shiftDownToClear, withoutStaleRoutes } from "./holdInPlace";

const node = (id: string, parentId: string | null = null) => ({
  id,
  parentId,
  width: 100,
  height: 50,
});
const comp = (id: string, extra: Partial<Component> = {}) =>
  ({ id, name: id, parentId: null, ...extra }) as unknown as Component;

describe("heldIds", () => {
  it("holds what is locked and what sits inside something locked", () => {
    const components = {
      a: comp("a"),
      box: comp("box", { locked: true }),
      inner: comp("inner", { parentId: "box" }),
    };
    const graph: LayoutGraph = {
      nodes: [node("a"), node("box"), node("inner", "box")],
      edges: [],
    };
    expect([...heldIds(components, graph)].sort()).toEqual(["box", "inner"]);
  });
});

describe("shiftDownToClear", () => {
  it("is zero when nothing is in the way", () => {
    expect(shiftDownToClear([{ x: 0, y: 0, width: 10, height: 10 }], [])).toBe(0);
  });
  it("jumps below the obstacles it would hit, one after the other", () => {
    const box = { x: 0, y: 0, width: 100, height: 50 };
    const obstacles = [
      { x: 0, y: 10, width: 100, height: 50 },
      { x: 0, y: 100, width: 100, height: 50 },
    ];
    const dy = shiftDownToClear([box], obstacles, 10);
    // clear of both, 10 below the lowest
    expect(dy).toBe(150 + 10);
  });
});

describe("holdInPlace", () => {
  const graph: LayoutGraph = { nodes: [node("pinned"), node("free")], edges: [] };
  const applied: AppliedLayout[] = [
    { elementId: "pinned", x: 0, y: 0 },
    { elementId: "free", x: 300, y: 0 },
  ];
  it("puts a held element back and leaves the rest where ELK put it when they do not meet", () => {
    const out = holdInPlace({
      graph,
      applied,
      stored: { pinned: { elementId: "pinned", x: 10, y: 400 } },
      held: new Set(["pinned"]),
    });
    expect(out.applied.find((e) => e.elementId === "pinned")).toMatchObject({ x: 10, y: 400 });
    expect(out.applied.find((e) => e.elementId === "free")).toMatchObject({ x: 300, y: 0 });
    expect([...out.moved]).toEqual(["pinned"]);
  });
  it("slides what ELK put on a held element below it", () => {
    const out = holdInPlace({
      graph,
      applied,
      stored: { pinned: { elementId: "pinned", x: 300, y: 0 } },
      held: new Set(["pinned"]),
    });
    const free = out.applied.find((e) => e.elementId === "free")!;
    expect(free.x).toBe(300);
    expect(free.y).toBeGreaterThanOrEqual(50);
    expect(out.moved.has("free")).toBe(true);
  });
  it("does not touch anything without a held element", () => {
    const out = holdInPlace({ graph, applied, stored: {}, held: new Set() });
    expect(out.applied).toEqual(applied);
    expect(out.moved.size).toBe(0);
  });
});

describe("withoutStaleRoutes", () => {
  it("drops the routes of edges that touch a moved element", () => {
    const g: LayoutGraph = {
      nodes: [node("a"), node("b"), node("c")],
      edges: [
        { id: "ab", sourceId: "a", targetId: "b" },
        { id: "bc", sourceId: "b", targetId: "c" },
      ],
    };
    const result = {
      boxes: new Map(),
      edgeRoutes: new Map([
        ["ab", [{ x: 0, y: 0 }]],
        ["bc", [{ x: 1, y: 1 }]],
      ]),
      handleOrder: { outgoing: new Map(), incoming: new Map() },
    } as unknown as LayoutResult;
    const out = withoutStaleRoutes(g, result, new Set(["a"]));
    expect([...out.edgeRoutes.keys()]).toEqual(["bc"]);
  });
});
