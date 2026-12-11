import { describe, expect, it } from "vitest";
import {
  DUPLICATE_GAP,
  DUPLICATE_MAX_STEPS,
  planDuplicatePosition,
  type PlacementRect,
} from "./duplicatePlacement";

const bounds: PlacementRect = { x: 100, y: 100, width: 400, height: 300 };

describe("planDuplicatePosition", () => {
  it("goes to the right when the diagram reads left to right", () => {
    expect(planDuplicatePosition({ bounds, occupied: [], direction: undefined })).toEqual({
      x: 540,
      y: 100,
    });
  });

  it("goes below when the diagram reads top to bottom", () => {
    expect(planDuplicatePosition({ bounds, occupied: [], direction: "TB" })).toEqual({
      x: 100,
      y: 440,
    });
  });

  it("moves on past a node in the way", () => {
    const blocker = { x: 540, y: 100, width: 160, height: 100 };
    const spot = planDuplicatePosition({ bounds, occupied: [blocker], direction: undefined });
    expect(spot).toEqual({ x: 540 + 440, y: 100 });
  });

  it("moves on through a chain of nodes", () => {
    const occupied = [
      { x: 540, y: 100, width: 100, height: 100 },
      { x: 980, y: 100, width: 100, height: 100 },
    ];
    expect(planDuplicatePosition({ bounds, occupied, direction: undefined }).x).toBe(1420);
  });

  it("does not count rectangles that only touch", () => {
    const touching = { x: 940, y: 100, width: 100, height: 100 }; // starts where the copy ends
    expect(planDuplicatePosition({ bounds, occupied: [touching], direction: undefined }).x).toBe(
      540,
    );
  });

  it("settles after the step cap", () => {
    const wall = { x: 0, y: 0, width: 1_000_000, height: 1_000_000 };
    const spot = planDuplicatePosition({ bounds, occupied: [wall], direction: undefined });
    expect(spot.x).toBe(100 + (400 + DUPLICATE_GAP) * (DUPLICATE_MAX_STEPS + 1));
  });
});
