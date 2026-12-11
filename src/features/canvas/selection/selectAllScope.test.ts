import { describe, expect, it } from "vitest";
import { nextSelectAllScope, SELECT_ALL_CYCLE_WINDOW_MS } from "./selectAllScope";

const both = { hasNodes: true, hasEdges: true };

describe("nextSelectAllScope", () => {
  it("starts at all", () => {
    expect(nextSelectAllScope(null, 0, both)).toBe("all");
  });

  it("cycles all → nodes → edges → all inside the window", () => {
    expect(nextSelectAllScope("all", 600, both)).toBe("nodes");
    expect(nextSelectAllScope("nodes", 600, both)).toBe("edges");
    expect(nextSelectAllScope("edges", 600, both)).toBe("all");
  });

  it("starts over after the window", () => {
    expect(nextSelectAllScope("nodes", SELECT_ALL_CYCLE_WINDOW_MS + 1, both)).toBe("all");
  });

  it("stays on all when a scope would be empty or equal to all", () => {
    expect(nextSelectAllScope("all", 100, { hasNodes: true, hasEdges: false })).toBe("all");
    expect(nextSelectAllScope("all", 100, { hasNodes: false, hasEdges: true })).toBe("all");
  });
});
