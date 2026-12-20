import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi, afterEach } from "vitest";
import type { Node, NodeChange } from "@xyflow/react";
import type { Diagram } from "@/features/diagram";
import { holdCardExpanded } from "../nodes/CardNode/expandedCards";
import { useNodeDragParenting } from "./useNodeDragParenting";

/**
 * React Flow re-measures nodes through a ResizeObserver, so a single store
 * change can produce one dimension change per node on screen. Those were
 * batched into a Map and then written one store call at a time -- and every
 * store call serialises the whole workspace. Measured on a production build
 * with 400 nodes, one arrow-key nudge produced 800 store writes and 838
 * JSON.stringify calls; the flush is where 800 of them came from.
 *
 * The batch has to reach the store as one write.
 */
const NODE_COUNT = 50;

function buildFixture() {
  const components: Record<string, unknown> = {};
  const nodeLayouts: Record<string, unknown> = {};
  const nodes: Node[] = [];
  for (let i = 0; i < NODE_COUNT; i++) {
    const id = `n-${i}`;
    nodes.push({ id, type: "c4", position: { x: i * 10, y: 0 }, data: {} });
    components[id] = { id, name: id, type: "container", parentId: null };
    nodeLayouts[id] = { elementId: id, x: i * 10, y: 0 };
  }
  const diagram = {
    id: "dimension-flush-diagram",
    name: "dimension flush",
    level: "container",
    createdAt: 0,
    updatedAt: 0,
    snapshot: { components, connections: {}, flows: {}, iconLibrary: {} },
    nodeLayouts,
    edgeLayouts: {},
    viewport: { x: 0, y: 0, zoom: 1 },
    folderId: null,
  } as unknown as Diagram;
  return { nodes, diagram };
}

const dimensionChange = (id: string, width: number, height: number): NodeChange =>
  ({ type: "dimensions", id, dimensions: { width, height }, resizing: false }) as NodeChange;

/** Runs whatever the hook scheduled on the next animation frame. */
async function drainAnimationFrame() {
  await act(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("dimension flush", () => {
  it("writes a whole batch of re-measured nodes in one store call", async () => {
    const { nodes, diagram } = buildFixture();
    const updateNodeLayout = vi.fn();
    const batchUpdateNodeLayouts = vi.fn();

    const { result } = renderHook(() =>
      useNodeDragParenting({
        diagram,
        nodes,
        updateNodeLayout,
        batchUpdateNodeLayouts,
        batchCommitNodeDrag: vi.fn(),
      }),
    );

    act(() => {
      result.current.onNodesChange(nodes.map((n, i) => dimensionChange(n.id, 100 + i, 50 + i)));
    });
    await drainAnimationFrame();

    const storeCalls =
      updateNodeLayout.mock.calls.length + batchUpdateNodeLayouts.mock.calls.length;
    expect(storeCalls).toBe(1);
    expect(batchUpdateNodeLayouts).toHaveBeenCalledTimes(1);
    expect(batchUpdateNodeLayouts.mock.calls[0][0]).toHaveLength(NODE_COUNT);
  });

  it("carries each node's measured size and its stored position", async () => {
    const { nodes, diagram } = buildFixture();
    const batchUpdateNodeLayouts = vi.fn();

    const { result } = renderHook(() =>
      useNodeDragParenting({
        diagram,
        nodes,
        updateNodeLayout: vi.fn(),
        batchUpdateNodeLayouts,
        batchCommitNodeDrag: vi.fn(),
      }),
    );

    act(() => {
      result.current.onNodesChange([dimensionChange("n-3", 111, 222)]);
    });
    await drainAnimationFrame();

    expect(batchUpdateNodeLayouts).toHaveBeenCalledWith([
      { elementId: "n-3", position: { x: 30, y: 0 }, dimensions: { width: 111, height: 222 } },
    ]);
  });

  it("writes nothing when nothing was re-measured", async () => {
    const { nodes, diagram } = buildFixture();
    const batchUpdateNodeLayouts = vi.fn();
    const updateNodeLayout = vi.fn();

    renderHook(() =>
      useNodeDragParenting({
        diagram,
        nodes,
        updateNodeLayout,
        batchUpdateNodeLayouts,
        batchCommitNodeDrag: vi.fn(),
      }),
    );
    await drainAnimationFrame();

    expect(batchUpdateNodeLayouts).not.toHaveBeenCalled();
    expect(updateNodeLayout).not.toHaveBeenCalled();
  });

  /**
   * React Flow measures with `offsetWidth` / `offsetHeight`, which are whole
   * pixels. A panel the layout sized at 933.333 measures 933, and writing that
   * back changed the stored size while the canvas kept drawing 933.333 — the
   * editor no longer matched its own store, and the viewer, which draws the
   * store, drew a different box. Less than a pixel off is the DOM rounding, not
   * a size the node took.
   */
  it("does not write the DOM's rounding of a fractional size back", async () => {
    const { nodes, diagram } = buildFixture();
    diagram.nodeLayouts["n-3"] = { elementId: "n-3", x: 30, y: 0, width: 1860, height: 933.3333 };
    const batchUpdateNodeLayouts = vi.fn();

    const { result } = renderHook(() =>
      useNodeDragParenting({
        diagram,
        nodes,
        updateNodeLayout: vi.fn(),
        batchUpdateNodeLayouts,
        batchCommitNodeDrag: vi.fn(),
      }),
    );

    act(() => {
      result.current.onNodesChange([dimensionChange("n-3", 1860, 933)]);
    });
    await drainAnimationFrame();

    expect(batchUpdateNodeLayouts).not.toHaveBeenCalled();
  });

  it("still writes a size that really changed, however the node is sized", async () => {
    const { nodes, diagram } = buildFixture();
    diagram.nodeLayouts["n-3"] = { elementId: "n-3", x: 30, y: 0, width: 1860, height: 933.3333 };
    const batchUpdateNodeLayouts = vi.fn();

    const { result } = renderHook(() =>
      useNodeDragParenting({
        diagram,
        nodes,
        updateNodeLayout: vi.fn(),
        batchUpdateNodeLayouts,
        batchCommitNodeDrag: vi.fn(),
      }),
    );

    act(() => {
      result.current.onNodesChange([dimensionChange("n-3", 1860, 960)]);
    });
    await drainAnimationFrame();

    expect(batchUpdateNodeLayouts).toHaveBeenCalledWith([
      { elementId: "n-3", position: { x: 30, y: 0 }, dimensions: { width: 1860, height: 960 } },
    ]);
  });

  /**
   * A card declares its stored height as a floor on both surfaces (RT-041), so
   * a selected card's expansion written back would become its height for good.
   */
  it("does not write an expanded card's size back, and writes it once it rests", async () => {
    const { nodes, diagram } = buildFixture();
    diagram.nodeLayouts["n-3"] = { elementId: "n-3", x: 30, y: 0, width: 260, height: 180 };
    const batchUpdateNodeLayouts = vi.fn();

    const { result } = renderHook(() =>
      useNodeDragParenting({
        diagram,
        nodes,
        updateNodeLayout: vi.fn(),
        batchUpdateNodeLayouts,
        batchCommitNodeDrag: vi.fn(),
      }),
    );

    const release = holdCardExpanded("n-3");
    act(() => {
      result.current.onNodesChange([dimensionChange("n-3", 260, 320)]);
    });
    await drainAnimationFrame();
    expect(batchUpdateNodeLayouts).not.toHaveBeenCalled();

    release();
    act(() => {
      result.current.onNodesChange([dimensionChange("n-3", 260, 200)]);
    });
    await drainAnimationFrame();
    expect(batchUpdateNodeLayouts).toHaveBeenCalledWith([
      { elementId: "n-3", position: { x: 30, y: 0 }, dimensions: { width: 260, height: 200 } },
    ]);
  });
});

describe("resize commit throttle", () => {
  const resizeChange = (id: string, width: number, resizing: boolean): NodeChange =>
    ({ type: "dimensions", id, dimensions: { width, height: 60 }, resizing }) as NodeChange;

  it("writes the latest size at most once per window while the handle is held, and the rest on release", () => {
    vi.useFakeTimers();
    try {
      const { nodes, diagram } = buildFixture();
      const batchUpdateNodeLayouts = vi.fn();
      const { result } = renderHook(() =>
        useNodeDragParenting({
          diagram,
          nodes,
          updateNodeLayout: vi.fn(),
          batchUpdateNodeLayouts,
          batchCommitNodeDrag: vi.fn(),
        }),
      );

      act(() => {
        for (let w = 101; w <= 120; w++)
          result.current.onNodesChange([resizeChange("n-3", w, true)]);
      });
      expect(batchUpdateNodeLayouts).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(batchUpdateNodeLayouts).toHaveBeenCalledTimes(1);
      expect(batchUpdateNodeLayouts).toHaveBeenLastCalledWith([
        { elementId: "n-3", position: { x: 30, y: 0 }, dimensions: { width: 120, height: 60 } },
      ]);

      act(() => {
        result.current.onNodesChange([resizeChange("n-3", 130, true)]);
        result.current.onNodesChange([resizeChange("n-3", 140, false)]);
        vi.advanceTimersByTime(50);
      });
      expect(batchUpdateNodeLayouts).toHaveBeenCalledTimes(2);
      expect(batchUpdateNodeLayouts).toHaveBeenLastCalledWith([
        { elementId: "n-3", position: { x: 30, y: 0 }, dimensions: { width: 140, height: 60 } },
      ]);

      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(batchUpdateNodeLayouts).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
