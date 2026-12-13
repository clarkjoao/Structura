import { afterEach, describe, expect, it } from "vitest";
import { pickVisibleAnchor } from "../edges/geometry/visibleAnchor";
import { placeFloatingToolbar } from "./floatingToolbarPlacement";
import { useCanvasInsetsStore, visibleViewport } from "./canvasInsets.store";

afterEach(() => useCanvasInsetsStore.getState().setRight(0));

describe("what the right rail covers", () => {
  it("leaves out of the viewport the width the rail covers", () => {
    expect(visibleViewport({ width: 1000, height: 600 }, 360)).toEqual({ width: 640, height: 600 });
  });

  it("never goes negative, and ignores a negative inset", () => {
    expect(visibleViewport({ width: 300, height: 600 }, 900).width).toBe(0);
    expect(visibleViewport({ width: 300, height: 600 }, -50).width).toBe(300);
  });

  it("keeps a toolbar out from behind the panel", () => {
    const target = { x: 900, y: 300, width: 0, height: 0 };
    const toolbar = { width: 300, height: 36 };
    const behind = placeFloatingToolbar({
      target,
      toolbar,
      viewport: { width: 1000, height: 600 },
    });
    const clear = placeFloatingToolbar({
      target,
      toolbar,
      viewport: visibleViewport({ width: 1000, height: 600 }, 360),
    });
    expect(behind.x + toolbar.width).toBeGreaterThan(640);
    expect(clear.x + toolbar.width).toBeLessThanOrEqual(640);
  });

  it("moves an edge's toolbar anchor off the stretch the panel covers", () => {
    const samples = Array.from({ length: 41 }, (_, i) => ({ x: i * 100, y: 100 }));
    const anchor = (rightInset: number) =>
      pickVisibleAnchor({
        samples,
        preferred: { x: 2000, y: 100 },
        transform: [0, 0, 1],
        viewport: visibleViewport({ width: 1000, height: 600 }, rightInset),
      });
    // Without the panel the visible stretch is x 0..1000 (middle ~500); with it, 0..640 (~320).
    expect(anchor(0).x).toBeGreaterThan(anchor(360).x);
    expect(anchor(360).x).toBeLessThanOrEqual(640);
  });

  it("is a store the rail writes and the toolbars read", () => {
    useCanvasInsetsStore.getState().setRight(420);
    expect(useCanvasInsetsStore.getState().right).toBe(420);
  });
});
