import { describe, expect, it } from "vitest";
import type { LayoutGraph, LayoutResult } from "./contract";
import { alignColumnsRight } from "./columnAlign";
import { layout } from "./layoutEngine";

const node = (id: string, width: number, parentId: string | null = null) => ({
  id,
  parentId,
  width,
  height: 80,
});

describe("alignColumnsRight", () => {
  it("puts every node of a column on the widest node's right edge", async () => {
    const graph: LayoutGraph = {
      nodes: [node("a", 180), node("b", 300), node("c", 120), node("d", 260), node("e", 180)],
      edges: [
        { id: "1", sourceId: "a", targetId: "b" },
        { id: "2", sourceId: "a", targetId: "c" },
        { id: "3", sourceId: "a", targetId: "d" },
        { id: "4", sourceId: "b", targetId: "e" },
      ],
    };
    const result = await layout(graph);
    const aligned = alignColumnsRight(graph, result);
    const right = (id: string) => aligned.boxes.get(id)!.x + aligned.boxes.get(id)!.width;
    expect(right("b")).toBe(right("c"));
    expect(right("b")).toBe(right("d"));
    // Same size, same row, and the other columns stay put.
    expect(aligned.boxes.get("c")!.y).toBe(result.boxes.get("c")!.y);
    expect(aligned.boxes.get("c")!.width).toBe(120);
    expect(aligned.boxes.get("e")).toEqual(result.boxes.get("e"));
    expect(aligned.bounds).toEqual(result.bounds);
  });

  it("aligns siblings inside a container separately from the outside", () => {
    const graph: LayoutGraph = {
      nodes: [node("p", 400), node("x", 100, "p"), node("y", 200, "p"), node("z", 90)],
      edges: [],
    };
    const box = (x: number, width: number) => ({ x, y: 0, width, height: 80 });
    const result: LayoutResult = {
      boxes: new Map([
        ["p", box(0, 400)],
        ["x", box(20, 100)],
        ["y", box(20, 200)],
        ["z", box(0, 90)],
      ]),
      edgeRoutes: new Map(),
      handleOrder: { outgoing: new Map(), incoming: new Map() },
      bounds: { width: 400, height: 80 },
    };
    const aligned = alignColumnsRight(graph, result);
    expect(aligned.boxes.get("x")!.x).toBe(120);
    expect(aligned.boxes.get("y")!.x).toBe(20);
    // `p` and `z` share a column among the roots.
    expect(aligned.boxes.get("z")!.x).toBe(310);
  });

  it("leaves a lone node alone", () => {
    const graph: LayoutGraph = { nodes: [node("a", 100)], edges: [] };
    const result = {
      boxes: new Map([["a", { x: 5, y: 0, width: 100, height: 80 }]]),
      edgeRoutes: new Map(),
      handleOrder: { outgoing: new Map(), incoming: new Map() },
      bounds: { width: 105, height: 80 },
    } as LayoutResult;
    expect(alignColumnsRight(graph, result).boxes.get("a")!.x).toBe(5);
  });
});
