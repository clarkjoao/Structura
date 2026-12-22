import { describe, expect, it } from "vitest";
import type { Diagram } from "@/features/diagram";
import { searchWorkspace } from "./dashboard.utils";

function diagram(
  id: string,
  name: string,
  extra: Partial<Diagram> = {},
  comps: string[] = [],
): Diagram {
  return {
    id,
    name,
    level: "context",
    createdAt: 1,
    updatedAt: 1,
    snapshot: {
      components: Object.fromEntries(
        comps.map((c, i) => [`c${i}`, { id: `c${i}`, name: c, description: "", type: "system" }]),
      ),
      connections: {},
      flows: {},
      iconLibrary: {},
    },
    nodeLayouts: {},
    edgeLayouts: {},
    viewport: { x: 0, y: 0, zoom: 1 },
    ...extra,
  } as unknown as Diagram;
}

describe("searchWorkspace", () => {
  const all = [
    diagram("d1", "Payments overview", { domain: "Billing" }, ["Gateway"]),
    diagram("d2", "Checkout", { description: "Takes payments from the cart" }, [
      "Cart",
      "Payments API",
    ]),
    diagram("d3", "Payments", {}, []),
  ];

  it("is null for an empty or blank query, so no search is active", () => {
    expect(searchWorkspace(all, "")).toBeNull();
    expect(searchWorkspace(all, "   ")).toBeNull();
  });

  it("finds a diagram by its name, its description or its domain", () => {
    expect(searchWorkspace(all, "checkout")!.diagrams.map((d) => d.id)).toEqual(["d2"]);
    expect(searchWorkspace(all, "cart")!.diagrams.map((d) => d.id)).toEqual(["d2"]);
    expect(searchWorkspace(all, "billing")!.diagrams.map((d) => d.id)).toEqual(["d1"]);
  });

  it("ranks an exact name first, then a prefix, then a mention", () => {
    expect(searchWorkspace(all, "payments")!.diagrams.map((d) => d.id)).toEqual(["d3", "d1", "d2"]);
  });

  it("still finds components, with the diagram they live in", () => {
    const result = searchWorkspace(all, "gateway")!;
    expect(result.components.map((c) => [c.name, c.diagramName])).toEqual([
      ["Gateway", "Payments overview"],
    ]);
    expect(result.diagrams).toEqual([]);
  });

  it("matches without regard to case", () => {
    expect(searchWorkspace(all, "CHECKOUT")!.diagrams).toHaveLength(1);
  });

  it("returns empty lists, not null, when nothing matches", () => {
    expect(searchWorkspace(all, "zzz")).toEqual({ diagrams: [], components: [] });
  });
});
