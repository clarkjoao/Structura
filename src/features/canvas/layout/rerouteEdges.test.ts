import { describe, expect, it } from "vitest";
import type { Component } from "@/features/diagram/model/component.types";
import type { Connection } from "@/features/diagram/model/connection.types";
import { planReroute } from "./rerouteEdges";

const comp = (id: string, parentId: string | null = null) => ({ id, parentId }) as Component;
const conn = (id: string, sourceId: string, targetId: string, extra: object = {}) =>
  ({ id, sourceId, targetId, ...extra }) as Connection;
const at = (elementId: string, x: number, y: number) => [elementId, { elementId, x, y }] as const;

describe("planReroute", () => {
  const components = { s: comp("s"), top: comp("top"), bottom: comp("bottom") };
  const nodeLayouts = Object.fromEntries([
    at("s", 0, 100),
    at("top", 400, 0),
    at("bottom", 400, 400),
  ]);

  it("orders a side's slots by where the other ends sit, so the lines do not cross", () => {
    // Assigned in the wrong order: the first edge goes down, the second goes up.
    const connections = [conn("down", "s", "bottom"), conn("up", "s", "top")];
    const plan = planReroute({ components, connections, nodeLayouts });
    expect(plan.effects.handleOrders).toContainEqual({
      componentId: "s",
      side: "outgoing",
      connectionIds: ["up", "down"],
    });
    expect(plan.effects.resetConnectionIds).toEqual(["down", "up"]);
    expect(plan.effects.routes).toEqual([]);
  });

  it("orders along the other axis in a top-to-bottom diagram", () => {
    const layouts = Object.fromEntries([
      at("s", 100, 0),
      at("top", 0, 400),
      at("bottom", 400, 400),
    ]);
    const connections = [conn("right", "s", "bottom"), conn("left", "s", "top")];
    const plan = planReroute({ components, connections, nodeLayouts: layouts, direction: "TB" });
    expect(plan.effects.handleOrders[0]?.connectionIds).toEqual(["left", "right"]);
  });

  it("leaves an edge on the cross-axis handles out of the order", () => {
    const connections = [
      conn("down", "s", "bottom"),
      conn("up", "s", "top"),
      conn("side", "s", "top", { sourceSide: "bottom" }),
    ];
    const plan = planReroute({ components, connections, nodeLayouts });
    const out = plan.effects.handleOrders.find((o) => o.componentId === "s");
    expect(out?.connectionIds).toEqual(["up", "down"]);
  });

  it("reroutes only the given edges, but orders the whole side they attach to", () => {
    const connections = [conn("down", "s", "bottom"), conn("up", "s", "top")];
    const plan = planReroute({
      components,
      connections,
      nodeLayouts,
      connectionIds: new Set(["down"]),
    });
    expect(plan.rerouted).toBe(1);
    expect(plan.effects.resetConnectionIds).toEqual(["down"]);
    expect(plan.effects.handleOrders.find((o) => o.componentId === "s")?.connectionIds).toEqual([
      "up",
      "down",
    ]);
  });

  it("measures a nested element from its container", () => {
    const nested = { ...components, inner: comp("inner", "top") };
    const layouts = { ...nodeLayouts, ...Object.fromEntries([at("inner", 10, 500)]) };
    // inner sits at y 500 + top's 0, below `bottom`.
    const connections = [conn("a", "s", "inner"), conn("b", "s", "bottom")];
    const plan = planReroute({ components: nested, connections, nodeLayouts: layouts });
    expect(plan.effects.handleOrders.find((o) => o.componentId === "s")?.connectionIds).toEqual([
      "b",
      "a",
    ]);
  });
});
