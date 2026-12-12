import { describe, expect, it } from "vitest";
import type { Component } from "@/features/diagram/model/component.types";
import type { Connection } from "@/features/diagram/model/connection.types";
import { keptManualRoutes } from "./keepManualRoutes";

const comp = (id: string, parentId: string | null = null) => ({ id, parentId }) as Component;
const conn = (id: string, sourceId: string, targetId: string) =>
  ({ id, sourceId, targetId }) as Connection;
const point = { id: "p", x: 1, y: 1 };

const base = {
  connections: [conn("e1", "a", "b")],
  edgeLayouts: { e1: { points: [point], manual: true as const } },
  components: { a: comp("a"), b: comp("b") },
  nodeLayouts: {
    a: { elementId: "a", x: 0, y: 0 },
    b: { elementId: "b", x: 300, y: 0 },
  },
};

describe("keptManualRoutes", () => {
  it("keeps a hand-drawn route whose ends stay where they are", () => {
    const layouts = [{ elementId: "a", x: 0, y: 0 }];
    expect([...keptManualRoutes({ ...base, layouts })]).toEqual(["e1"]);
  });

  it("redraws it when an end moves", () => {
    const layouts = [{ elementId: "b", x: 300, y: 120 }];
    expect(keptManualRoutes({ ...base, layouts }).size).toBe(0);
  });

  it("redraws it when a container around an end moves", () => {
    const components = { a: comp("a", "p"), b: comp("b"), p: comp("p") };
    const nodeLayouts = { ...base.nodeLayouts, p: { elementId: "p", x: 0, y: 0 } };
    const layouts = [{ elementId: "p", x: 50, y: 0 }];
    expect(keptManualRoutes({ ...base, components, nodeLayouts, layouts }).size).toBe(0);
  });

  it("ignores routes a layout drew and edges outside the scope", () => {
    const layouts: [] = [];
    const drawnByLayout = { e1: { points: [point] } };
    expect(keptManualRoutes({ ...base, edgeLayouts: drawnByLayout, layouts }).size).toBe(0);
    expect(keptManualRoutes({ ...base, layouts, within: new Set(["other"]) }).size).toBe(0);
  });
});
