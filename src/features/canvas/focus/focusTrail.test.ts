import type { ReactFlowInstance } from "@xyflow/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { goBackInFocusTrail, navigateToComponent } from "./focusComponents";
import { MAX_FOCUS_TRAIL, useFocusTrailStore } from "./focusTrail.store";

function fakeFlow(existing: string[], viewport = { x: 5, y: 6, zoom: 0.5 }) {
  const setViewport = vi.fn();
  const flow = {
    getNode: (id: string) => (existing.includes(id) ? { id } : undefined),
    getEdge: () => undefined,
    getViewport: () => viewport,
    setViewport,
    fitView: vi.fn(),
  } as unknown as ReactFlowInstance;
  return { flow, setViewport };
}

function fakeState(nodeId: string | null) {
  const state = {
    selectedNodeId: nodeId,
    selectedNodeIds: new Set(nodeId ? [nodeId] : []),
    selectedEdgeId: null as string | null,
    setSelectedNodeId: vi.fn((id: string | null) => void (state.selectedNodeId = id)),
    setSelectedNodeIds: vi.fn((ids: Set<string> | ((prev: Set<string>) => Set<string>)) => {
      state.selectedNodeIds = typeof ids === "function" ? ids(state.selectedNodeIds) : ids;
    }),
    setSelectedEdgeId: vi.fn((id: string | null) => void (state.selectedEdgeId = id)),
  };
  return state;
}

const nameOf = (id: string) => `name-${id}`;
const trail = () => useFocusTrailStore.getState();

beforeEach(() => trail().clear());

describe("focus trail", () => {
  it("remembers where a go-to jump came from", () => {
    const { flow } = fakeFlow(["a", "b"]);
    const state = fakeState("a");
    navigateToComponent(flow, state, "b", nameOf);
    expect(state.selectedNodeId).toBe("b");
    expect(trail().entries).toHaveLength(1);
    expect(trail().entries[0]).toMatchObject({ nodeIds: ["a"], label: "name-a" });
  });

  it("remembers nothing when nothing is selected or the target is the selection", () => {
    const { flow } = fakeFlow(["a", "b"]);
    navigateToComponent(flow, fakeState(null), "b", nameOf);
    navigateToComponent(flow, fakeState("b"), "b", nameOf);
    expect(trail().entries).toHaveLength(0);
  });

  it("goes back with the selection and the viewport", () => {
    const { flow, setViewport } = fakeFlow(["a", "b"]);
    const state = fakeState("a");
    navigateToComponent(flow, state, "b", nameOf);
    expect(goBackInFocusTrail(flow, state)).toBe(true);
    expect(state.selectedNodeId).toBe("a");
    expect(setViewport).toHaveBeenCalledWith({ x: 5, y: 6, zoom: 0.5 }, expect.anything());
    expect(trail().entries).toHaveLength(0);
  });

  it("unwinds chained jumps in order", () => {
    const { flow } = fakeFlow(["a", "b", "c"]);
    const state = fakeState("a");
    navigateToComponent(flow, state, "b", nameOf);
    navigateToComponent(flow, state, "c", nameOf);
    goBackInFocusTrail(flow, state);
    expect(state.selectedNodeId).toBe("b");
    goBackInFocusTrail(flow, state);
    expect(state.selectedNodeId).toBe("a");
  });

  it("skips elements that no longer exist", () => {
    const { flow } = fakeFlow(["z", "c"]);
    trail().push({ nodeIds: ["z"], edgeIds: [], viewport: { x: 0, y: 0, zoom: 1 }, label: "z" });
    trail().push({ nodeIds: ["gone"], edgeIds: [], viewport: { x: 0, y: 0, zoom: 1 }, label: "g" });
    const state = fakeState("c");
    expect(goBackInFocusTrail(flow, state)).toBe(true);
    expect(state.selectedNodeId).toBe("z");
  });

  it("does nothing on an empty trail", () => {
    const { flow } = fakeFlow([]);
    expect(goBackInFocusTrail(flow, fakeState("a"))).toBe(false);
  });

  it("keeps at most MAX_FOCUS_TRAIL entries, dropping the oldest", () => {
    for (let i = 0; i < MAX_FOCUS_TRAIL + 5; i++) {
      trail().push({
        nodeIds: [`n${i}`],
        edgeIds: [],
        viewport: { x: 0, y: 0, zoom: 1 },
        label: "",
      });
    }
    expect(trail().entries).toHaveLength(MAX_FOCUS_TRAIL);
    expect(trail().entries[0]?.nodeIds[0]).toBe("n5");
  });
});
