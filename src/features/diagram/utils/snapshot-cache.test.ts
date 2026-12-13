import { describe, expect, it } from "vitest";
import { createTestDiagramStore } from "../store/test-utils";
import { evictCanvasSnapshot, getCachedCanvasSnapshot } from "./snapshot-cache";

describe("canvas snapshot cache", () => {
  it("reuses the resolved snapshot while the diagram's data is untouched", () => {
    const store = createTestDiagramStore();
    const d = store.getState().addDiagram("A", "container");
    const diagram = store.getState().diagrams[d.id];
    expect(getCachedCanvasSnapshot(diagram)).toBe(getCachedCanvasSnapshot(diagram));
  });

  it("forgets a diagram once it is evicted, and when it is deleted", () => {
    const store = createTestDiagramStore();
    const d = store.getState().addDiagram("A", "container");
    const diagram = store.getState().diagrams[d.id];
    const first = getCachedCanvasSnapshot(diagram);
    evictCanvasSnapshot(d.id);
    expect(getCachedCanvasSnapshot(diagram)).not.toBe(first);

    const again = getCachedCanvasSnapshot(diagram);
    store.getState().deleteDiagram(d.id);
    expect(getCachedCanvasSnapshot(diagram)).not.toBe(again);
  });
});
