import type { ReactFlowInstance } from "@xyflow/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCanvasSelectionStore } from "../hooks/useCanvasSelectionStore";
import { focusDuplicatedNodes } from "./focusComponents";

describe("focusDuplicatedNodes", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) =>
      setTimeout(() => cb(0), 16),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    useCanvasSelectionStore.getState().clearSelection();
  });

  it("selects the copies and frames them once they are measured", () => {
    let measured = false;
    const fitView = vi.fn();
    const flow = {
      setNodes: vi.fn(),
      getNode: (id: string) => ({ id }),
      getInternalNode: () => ({ measured: measured ? { width: 10, height: 10 } : {} }),
      fitView,
    } as unknown as ReactFlowInstance;

    focusDuplicatedNodes(flow, ["n1", "n2"]);
    expect([...useCanvasSelectionStore.getState().selectedNodeIds]).toEqual(["n1", "n2"]);
    expect(useCanvasSelectionStore.getState().selectedNodeId).toBe("n1");
    // React Flow's own `selected` is not written: the store is the only source.
    expect(flow.setNodes).not.toHaveBeenCalled();

    vi.advanceTimersByTime(100);
    expect(fitView).not.toHaveBeenCalled();
    measured = true;
    vi.advanceTimersByTime(40);
    expect(fitView).toHaveBeenCalledTimes(1);
    expect(fitView.mock.calls[0]?.[0]?.nodes).toEqual([{ id: "n1" }, { id: "n2" }]);
  });
});
