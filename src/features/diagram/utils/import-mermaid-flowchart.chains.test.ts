import { describe, expect, it } from "vitest";
import { parseMermaidFlowchart } from "./import-mermaid-flowchart";

const parse = (body: string) =>
  parseMermaidFlowchart(`flowchart LR\n${body}`, {}, {}, { x: 0, y: 0 });
const names = (plan: ReturnType<typeof parse>) => {
  const byId = new Map(plan.newComponents.map((c) => [c.id, c.name]));
  return plan.newConnections.map((c) => `${byId.get(c.sourceId)}->${byId.get(c.targetId)}`);
};

describe("flowchart edges whose target's name is inside the source's", () => {
  it.each([
    ["start --> a", "start->a"],
    ["orders --> order", "orders->order"],
    ["cart -->|pay| a", "cart->a"],
    ["start -- yes --> a", "start->a"],
    ["start ==> a", "start->a"],
    ["start -.-> a", "start->a"],
  ])("reads %s", (line, edge) => {
    const plan = parse(`  ${line}`);
    expect(plan.errors).toEqual([]);
    expect(names(plan)).toEqual([edge]);
  });

  it("keeps a node named start with its shape", () => {
    const plan = parse("  start([Order received]) --> a[Check]");
    expect(plan.errors).toEqual([]);
    expect(plan.newComponents.find((c) => c.name === "Order received")).toBeDefined();
    expect(names(plan)).toEqual(["Order received->Check"]);
  });
});

describe("chained flowchart edges", () => {
  it("reads a plain chain", () => {
    const plan = parse("  a --> b --> c");
    expect(plan.errors).toEqual([]);
    expect(names(plan)).toEqual(["a->b", "b->c"]);
  });

  it("reads a chain of nodes declared with shapes", () => {
    const plan = parse("  c[C] --> d[D] --> e[E]");
    expect(plan.errors).toEqual([]);
    expect(names(plan)).toEqual(["C->D", "D->E"]);
  });

  it("reads a chain with labels", () => {
    const plan = parse("  a -->|one| b -->|two| c");
    expect(plan.errors).toEqual([]);
    expect(names(plan)).toEqual(["a->b", "b->c"]);
    expect(plan.newConnections.map((c) => c.label)).toEqual(["one", "two"]);
  });

  it("reports what it cannot read after a declared node, instead of dropping it", () => {
    const plan = parse("  c[C] --> ??? nonsense");
    expect(plan.errors).toEqual(["Failed to parse line: c[C] --> ??? nonsense"]);
  });
});

describe("several edges between the same two nodes", () => {
  it("draws one connection with the labels joined, and says so", () => {
    const plan = parse(
      "  a -->|OrderCreated| b\n  a -->|OrderCancelled| b\n  a -->|OrderCreated| b",
    );
    expect(plan.errors).toEqual([]);
    expect(plan.newConnections.map((c) => c.label)).toEqual(["OrderCreated / OrderCancelled"]);
    expect(plan.warnings).toEqual([{ key: "edgeMerged", params: { source: "a", target: "b" } }]);
  });

  it("keeps edges in opposite directions apart", () => {
    const plan = parse("  a -->|X| b\n  b -->|Y| a");
    expect(names(plan)).toEqual(["a->b", "b->a"]);
    expect(plan.warnings).toEqual([]);
  });
});
