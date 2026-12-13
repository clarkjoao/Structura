import { describe, expect, it, vi } from "vitest";
import type { Component } from "@/features/diagram/model/component.types";
import type { Connection } from "@/features/diagram/model/connection.types";
import type { NodeLayout } from "@/features/diagram/model/layout.types";

/**
 * Scale guard for "Arrange": a whole-diagram plan must stay interactive as diagrams grow.
 * The ceilings are deliberately loose (about 5x what a laptop measures) so a slow CI runner
 * does not flake; they exist to catch an accidental quadratic step, not to benchmark.
 *
 * The plan's time is split into ELK itself and everything around it. In the app ELK runs in a
 * Web Worker (`elkRunner.ts`), so only the "around ELK" part blocks the main thread; in tests
 * there is no Worker and ELK runs inline, which is why the two are timed separately.
 */

const elkMs = { total: 0 };
vi.mock("./elkRunner", async (importOriginal) => {
  const original = await importOriginal<typeof import("./elkRunner")>();
  return {
    ...original,
    runElk: async (...args: Parameters<typeof original.runElk>) => {
      const start = performance.now();
      try {
        return await original.runElk(...args);
      } finally {
        elkMs.total += performance.now() - start;
      }
    },
  };
});

const { planDiagramAutoLayout } = await import("./autoLayoutDiagram");

/** `size` cards in groups of 10 under containers, chained inside each group, with several links between neighbouring groups. */
function syntheticDiagram(size: number) {
  const components: Record<string, Component> = {};
  const nodeLayouts: Record<string, NodeLayout> = {};
  const connections: Connection[] = [];
  const groups = Math.ceil(size / 10);
  for (let g = 0; g < groups; g += 1) {
    const gid = `g${g}`;
    components[gid] = {
      id: gid,
      name: gid,
      description: "",
      type: "container",
      parentId: null,
    } as unknown as Component;
    nodeLayouts[gid] = { elementId: gid, x: g * 40, y: 0 };
    for (let i = 0; i < 9; i += 1) {
      const id = `${gid}n${i}`;
      components[id] = {
        id,
        name: id,
        description: "",
        type: "service",
        parentId: gid,
      } as unknown as Component;
      nodeLayouts[id] = { elementId: id, x: i * 30, y: i * 20 };
      if (i > 0) {
        connections.push({
          id: `${id}-c`,
          sourceId: `${gid}n${i - 1}`,
          targetId: id,
          label: "",
        } as unknown as Connection);
      }
    }
    if (g > 0) {
      // Several links per pair of neighbouring groups, so the graph has real crossings to resolve.
      for (let i = 0; i < 9; i += 3) {
        connections.push({
          id: `${gid}-link${i}`,
          sourceId: `g${g - 1}n${i}`,
          targetId: `${gid}n${(i * 5) % 9}`,
          label: "",
        } as unknown as Connection);
      }
    }
  }
  return { components, nodeLayouts, connections };
}

describe("planDiagramAutoLayout at scale", () => {
  it.each([
    { elements: 100, ceilingMs: 6_000 },
    { elements: 300, ceilingMs: 15_000 },
    { elements: 700, ceilingMs: 60_000 },
  ])(
    "plans $elements elements within $ceilingMs ms",
    async ({ elements, ceilingMs }) => {
      const { components, nodeLayouts, connections } = syntheticDiagram(elements);
      elkMs.total = 0;
      const start = performance.now();
      const plan = await planDiagramAutoLayout({
        components,
        connections,
        nodeLayouts,
        autoRefs: true,
      });
      const total = performance.now() - start;

      expect(plan.layouts.length).toBeGreaterThanOrEqual(elements);
      expect(total).toBeLessThan(ceilingMs);
      // What is left once ELK's time is taken out is the part that blocks the page in the app.
      const aroundElk = total - elkMs.total;
      process.stderr.write(
        `[scale] ${elements} elements: plan ${Math.round(total)} ms, ELK ${Math.round(elkMs.total)} ms, around ELK ${Math.round(aroundElk)} ms\n`,
      );
      expect(aroundElk).toBeLessThan(2_000);
    },
    60_000,
  );
});
