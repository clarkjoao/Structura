import { describe, expect, it } from "vitest";
import type { Component } from "@/features/diagram/model/component.types";
import type { Connection } from "@/features/diagram/model/connection.types";
import type { NodeLayout } from "@/features/diagram/model/layout.types";
import { planDiagramAutoLayout } from "./autoLayoutDiagram";

const comp = (id: string, extra: Partial<Component> = {}) =>
  ({ id, name: id, description: "", type: "service", parentId: null, ...extra }) as Component;
const conn = (id: string, sourceId: string, targetId: string) =>
  ({ id, sourceId, targetId, label: "" }) as unknown as Connection;
const at = (elementId: string, x: number, y: number): NodeLayout => ({ elementId, x, y });

describe("arranging with a locked element", () => {
  const connections = [conn("ab", "a", "b"), conn("bc", "b", "c")];
  const nodeLayouts = { a: at("a", 0, 0), b: at("b", 900, 700), c: at("c", 200, 1400) };

  it("leaves the locked element where it is and arranges the rest", async () => {
    const plan = await planDiagramAutoLayout({
      components: { a: comp("a"), b: comp("b", { locked: true }), c: comp("c") },
      connections,
      nodeLayouts,
      autoRefs: false,
    });
    const b = plan.layouts.find((layout) => layout.elementId === "b");
    expect(b).toMatchObject({ x: 900, y: 700 });
    const others = plan.layouts.filter((layout) => layout.elementId !== "b");
    expect(others).toHaveLength(2);
  });

  it("keeps nothing on top of the locked element", async () => {
    const plan = await planDiagramAutoLayout({
      components: { a: comp("a"), b: comp("b", { locked: true }), c: comp("c") },
      connections,
      nodeLayouts: { ...nodeLayouts, b: at("b", 0, 0) },
      autoRefs: false,
    });
    const boxes = plan.layouts.map((layout) => {
      const node = plan.graph.nodes.find((candidate) => candidate.id === layout.elementId)!;
      return { id: layout.elementId, x: layout.x, y: layout.y, w: node.width, h: node.height };
    });
    for (const first of boxes) {
      for (const second of boxes) {
        if (first.id >= second.id) continue;
        const apart =
          first.x + first.w <= second.x ||
          second.x + second.w <= first.x ||
          first.y + first.h <= second.y ||
          second.y + second.h <= first.y;
        expect(apart, `${first.id} / ${second.id}`).toBe(true);
      }
    }
  });

  it("drops the route of an edge that touches the locked element", async () => {
    const plan = await planDiagramAutoLayout({
      components: { a: comp("a"), b: comp("b", { locked: true }), c: comp("c") },
      connections,
      nodeLayouts,
      autoRefs: false,
    });
    expect(plan.result.edgeRoutes.has("ab")).toBe(false);
    expect(plan.result.edgeRoutes.has("bc")).toBe(false);
  });
});
