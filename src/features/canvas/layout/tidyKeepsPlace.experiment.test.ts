import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { LayoutBox, LayoutGraph, LayoutResult } from "./contract";
import { layout, layoutElkGraph, layoutKeepingOrder } from "./layoutEngine";
import { measureReadability } from "./layoutReadability";
import { REFERENCE_DIAGRAMS, fixtureGraph } from "./reference-diagrams";

/**
 * "Tidy" experiment. Measurement only.
 *
 * The question: a diagram the author has moved around by hand is tidied. Does seeding ELK with
 * the positions it has now (`layoutKeepingOrder`, the interactive strategies) leave the picture
 * where it is better than a fresh layout, and at what cost in crossings?
 *
 * The hand-placed state is the reference layout with every leaf shifted by a seeded amount, up
 * to ±JITTER px on each axis — an author nudging boxes, not scrambling them.
 *
 * Measured 2026-12-12 over the four reference diagrams (moved elements / summed mean shift in px /
 * edge crossings): fresh layout 48 / 258 / 6, seeded 45 / 741 / 120. Seeding keeps no more
 * elements in place, moves them about three times as far and leaves twenty times the crossings,
 * the same result the insert experiment (`autoArrangeStability`) found. So there is no "tidy"
 * that runs ELK from the current positions: the menu's "Reroute edges" (`rerouteEdges.ts`) and the
 * selection's tidy tools move nothing or move only what was selected, and Arrange stays the one
 * whole-diagram layout.
 *
 *   TIDY_OUT=/some/file npx vitest run tidyKeepsPlace.experiment
 */

const JITTER = 90;
const MOVED_PX = 20;

/** A small seeded generator, so the numbers are the same on every run. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function absolute(graph: LayoutGraph, boxes: Map<string, LayoutBox>): Map<string, LayoutBox> {
  const parentOf = new Map(graph.nodes.map((node) => [node.id, node.parentId]));
  const out = new Map<string, LayoutBox>();
  const resolve = (id: string): LayoutBox | undefined => {
    const hit = out.get(id);
    if (hit) return hit;
    const box = boxes.get(id);
    if (!box) return undefined;
    const parentId = parentOf.get(id);
    const parent = parentId ? resolve(parentId) : undefined;
    const abs = { ...box, x: box.x + (parent?.x ?? 0), y: box.y + (parent?.y ?? 0) };
    out.set(id, abs);
    return abs;
  };
  for (const node of graph.nodes) resolve(node.id);
  return out;
}

function movement(before: Map<string, LayoutBox>, after: Map<string, LayoutBox>, ids: string[]) {
  const median = (values: number[]) =>
    [...values].sort((p, q) => p - q)[Math.floor(values.length / 2)] ?? 0;
  const panX = median(ids.map((id) => after.get(id)!.x - before.get(id)!.x));
  const panY = median(ids.map((id) => after.get(id)!.y - before.get(id)!.y));
  let moved = 0;
  let total = 0;
  for (const id of ids) {
    const a = before.get(id)!;
    const b = after.get(id)!;
    const shift = Math.hypot(b.x - a.x - panX, b.y - a.y - panY);
    total += shift;
    if (shift > MOVED_PX) moved += 1;
  }
  return { moved, mean: Math.round(total / ids.length) };
}

describe("tidy keeps place", () => {
  it("compares a fresh layout with one seeded by the hand-placed positions", async () => {
    const rows: string[] = [];
    const sums = { fresh: [0, 0, 0], seeded: [0, 0, 0] };

    for (const { name, diagram } of REFERENCE_DIAGRAMS) {
      const graph = fixtureGraph(diagram);
      const base = await layout(graph);
      const random = seeded(name.length * 7919);
      const parents = new Set(graph.nodes.map((n) => n.parentId).filter(Boolean));
      const leaves = graph.nodes.filter((n) => !parents.has(n.id)).map((n) => n.id);

      const handPlaced = new Map<string, LayoutBox>(
        [...base.boxes].map(([id, box]) => [
          id,
          leaves.includes(id)
            ? {
                ...box,
                x: box.x + (random() * 2 - 1) * JITTER,
                y: box.y + (random() * 2 - 1) * JITTER,
              }
            : box,
        ]),
      );
      const withPositions: LayoutGraph = {
        ...graph,
        nodes: graph.nodes.map((node) => {
          const box = handPlaced.get(node.id)!;
          return { ...node, position: { x: box.x, y: box.y } };
        }),
      };

      const fresh: LayoutResult = await layout(graph);
      const keep: LayoutResult = await layoutKeepingOrder(withPositions);
      const before = absolute(graph, handPlaced);
      const crossings = async (g: LayoutGraph, overrides?: Record<string, string>) =>
        measureReadability(await layoutElkGraph(g, overrides ?? {})).edgeCrossings;
      const interactive = {
        "elk.layered.layering.strategy": "INTERACTIVE",
        "elk.layered.crossingMinimization.strategy": "INTERACTIVE",
        "elk.layered.nodePlacement.strategy": "INTERACTIVE",
      };

      const measure = async (
        label: keyof typeof sums,
        result: LayoutResult,
        g: LayoutGraph,
        overrides?: Record<string, string>,
      ) => {
        const m = movement(before, absolute(graph, result.boxes), leaves);
        const c = await crossings(g, overrides);
        sums[label][0] += m.moved;
        sums[label][1] += m.mean;
        sums[label][2] += c;
        return `${label}: moved ${m.moved}/${leaves.length} (mean ${m.mean}px) crossings ${c}`;
      };
      rows.push(
        `${name}\n  ${await measure("fresh", fresh, graph)}\n  ${await measure("seeded", keep, withPositions, interactive)}`,
      );
    }

    writeFileSync(
      process.env.TIDY_OUT ?? "/dev/null",
      `${rows.join("\n")}\ntotals (moved, summed mean shift, crossings): fresh ${sums.fresh.join(
        " / ",
      )}  seeded ${sums.seeded.join(" / ")}`,
    );
    expect(rows.length).toBe(REFERENCE_DIAGRAMS.length);
  }, 120_000);
});
