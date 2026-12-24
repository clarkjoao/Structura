import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@/features/elements/bootstrap";
import { useDiagramStore } from "@/features/diagram";
import { clearAllPreviews, getPreview, setPreview } from "./previewCache";
import { useDiagramPreviewSync } from "./useDiagramPreviewSync";

const DEBOUNCE = 1500;

function addDiagram(name: string) {
  const store = useDiagramStore.getState();
  const diagram = store.addDiagram(name, "container");
  useDiagramStore.getState().openDiagram(diagram.id);
  return diagram.id;
}

async function run(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
}

beforeEach(() => {
  vi.useFakeTimers();
  clearAllPreviews();
  useDiagramStore.setState({ diagrams: {}, activeDiagramId: null });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useDiagramPreviewSync", () => {
  it("draws a light and a dark preview for every diagram that has none", async () => {
    const id = addDiagram("First");
    renderHook(() => useDiagramPreviewSync());
    expect(getPreview(id, "light")).toBeNull();
    await run(0);
    expect(getPreview(id, "light")).toContain("<svg");
    expect(getPreview(id, "dark")).toContain("<svg");
  });

  it("keeps a preview it already has and drops previews of diagrams that are gone", async () => {
    const id = addDiagram("Kept");
    setPreview(id, "<svg>cached-light</svg>", "light");
    setPreview("ghost", "<svg>orphan</svg>", "light");
    renderHook(() => useDiagramPreviewSync());
    await run(0);
    expect(getPreview(id, "light")).toBe("<svg>cached-light</svg>");
    expect(getPreview(id, "dark")).toContain("<svg");
    expect(getPreview("ghost", "light")).toBeNull();
  });

  it("redraws the open diagram after edits settle, once for a burst of them", async () => {
    const id = addDiagram("Live");
    renderHook(() => useDiagramPreviewSync());
    await run(0);
    const before = getPreview(id, "light");

    useDiagramStore.getState().addComponent("container", "Brand new box", null, { x: 0, y: 0 });
    await run(DEBOUNCE - 100);
    useDiagramStore.getState().addComponent("container", "Another one", null, { x: 300, y: 0 });
    await run(DEBOUNCE - 100);
    // Still inside the debounce window after the second edit.
    expect(getPreview(id, "light")).toBe(before);

    await run(200);
    await run(0);
    const after = getPreview(id, "light");
    expect(after).not.toBe(before);
    // The empty diagram's placeholder gives way to one rect per new box.
    const rects = (svg: string | null) => (svg?.match(/<rect /g) ?? []).length;
    expect(rects(after)).toBeGreaterThan(rects(before));
    expect(rects(after)).toBe(2);
  });

  it("ignores changes that leave the open diagram's content alone", async () => {
    const id = addDiagram("Quiet");
    renderHook(() => useDiagramPreviewSync());
    await run(0);
    const before = getPreview(id, "light");
    useDiagramStore.setState({ clipboard: null });
    await run(DEBOUNCE + 100);
    expect(getPreview(id, "light")).toBe(before);
  });

  it("does nothing when no diagram is open", async () => {
    const id = addDiagram("A");
    renderHook(() => useDiagramPreviewSync());
    await run(0);
    useDiagramStore.setState({ activeDiagramId: null });
    useDiagramStore.getState().addDiagram("B", "container");
    await run(DEBOUNCE + 100);
    expect(getPreview(id, "light")).toContain("<svg");
  });

  it("does not redraw a diagram that was deleted before the idle work ran", async () => {
    const id = addDiagram("Short lived");
    renderHook(() => useDiagramPreviewSync());
    await run(0);
    useDiagramStore.getState().addComponent("container", "x", null, { x: 0, y: 0 });
    await run(DEBOUNCE);
    const before = getPreview(id, "light");
    useDiagramStore.setState({ diagrams: {} });
    await run(10);
    // Nothing to draw from: the old preview is left as it was, and nothing throws.
    expect(getPreview(id, "light")).toBe(before);
  });

  it("cancels pending work when it unmounts", async () => {
    const id = addDiagram("Gone");
    const { unmount } = renderHook(() => useDiagramPreviewSync());
    unmount();
    await run(0);
    expect(getPreview(id, "light")).toBeNull();

    const second = renderHook(() => useDiagramPreviewSync());
    await run(0);
    const before = getPreview(id, "light");
    useDiagramStore.getState().addComponent("container", "late", null, { x: 0, y: 0 });
    second.unmount();
    await run(DEBOUNCE + 100);
    expect(getPreview(id, "light")).toBe(before);
  });

  it("uses the browser's idle callback when there is one, and cancels it", async () => {
    const requestIdleCallback = vi.fn((cb: () => void) => {
      cb();
      return 7;
    });
    const cancelIdleCallback = vi.fn();
    vi.stubGlobal("requestIdleCallback", requestIdleCallback);
    vi.stubGlobal("cancelIdleCallback", cancelIdleCallback);
    const id = addDiagram("Idle");
    const { unmount } = renderHook(() => useDiagramPreviewSync());
    expect(requestIdleCallback).toHaveBeenCalledWith(expect.any(Function), { timeout: 2500 });
    expect(getPreview(id, "light")).toContain("<svg");
    unmount();
    expect(cancelIdleCallback).toHaveBeenCalledWith(7);
  });
});
