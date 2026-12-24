import type { ReactNode } from "react";
import { renderHook, act } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const flow = vi.hoisted(() => ({ nodes: new Set<string>(), diagram: null as unknown }));
const focus = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());

vi.mock("@xyflow/react", () => ({
  useReactFlow: () => ({ getNode: (id: string) => (flow.nodes.has(id) ? { id } : undefined) }),
}));
vi.mock("@/features/diagram", () => ({ useActiveDiagram: () => flow.diagram }));
vi.mock("../focus/focusComponents", () => ({ focusComponentsOnCanvas: focus }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import { useElementFocusFromUrl } from "./useElementFocusFromUrl";
import { useServiceFocusFromUrl } from "./useServiceFocusFromUrl";

const visual = {} as never;

const diagramWith = (components: Record<string, { id: string; serviceId?: string }>) => ({
  id: "d1",
  snapshot: { components },
});

function mount(hook: () => void, url: string) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
  );
  return renderHook(
    () => {
      hook();
      return useLocation();
    },
    { wrapper },
  );
}

/** Two animation frames, as the hooks wait for the canvas to lay its nodes out. */
async function frames() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "setTimeout"] });
  vi.clearAllMocks();
  flow.nodes = new Set();
  flow.diagram = diagramWith({});
});
afterEach(() => vi.useRealTimers());

describe("useElementFocusFromUrl", () => {
  it("focuses the node named in the URL once it is on the canvas, then clears the param", async () => {
    flow.nodes = new Set(["n1"]);
    const { result } = mount(() => useElementFocusFromUrl(visual), "/m?nodeId=n1&keep=1");
    await frames();
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith(expect.anything(), visual, ["n1"]);
    expect(result.current.search).toBe("?keep=1");
  });

  it("tells the user and clears the param when the node does not exist", async () => {
    const { result } = mount(() => useElementFocusFromUrl(visual), "/m?nodeId=ghost");
    await frames();
    expect(focus).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(result.current.search).toBe("");
  });

  it("does nothing without a nodeId in the URL", async () => {
    const { result } = mount(() => useElementFocusFromUrl(visual), "/m?other=1");
    await frames();
    expect(focus).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
    expect(result.current.search).toBe("?other=1");
  });

  it("does nothing while no diagram is open", async () => {
    flow.diagram = null;
    flow.nodes = new Set(["n1"]);
    mount(() => useElementFocusFromUrl(visual), "/m?nodeId=n1");
    await frames();
    expect(focus).not.toHaveBeenCalled();
  });

  it("does not focus if it unmounts before the canvas has painted", async () => {
    flow.nodes = new Set(["n1"]);
    const { unmount } = mount(() => useElementFocusFromUrl(visual), "/m?nodeId=n1");
    unmount();
    await frames();
    expect(focus).not.toHaveBeenCalled();
  });
});

describe("useServiceFocusFromUrl", () => {
  const withService = () =>
    diagramWith({
      a: { id: "a", serviceId: "svc" },
      b: { id: "b", serviceId: "svc" },
      c: { id: "c", serviceId: "other" },
    });

  it("focuses every element of the service that is on the canvas, then clears the param", async () => {
    flow.diagram = withService();
    flow.nodes = new Set(["a", "b", "c"]);
    const { result } = mount(() => useServiceFocusFromUrl(visual), "/m?serviceId=svc");
    await frames();
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith(expect.anything(), visual, ["a", "b"]);
    expect(result.current.search).toBe("");
  });

  it("focuses only the elements already drawn", async () => {
    flow.diagram = withService();
    flow.nodes = new Set(["b"]);
    mount(() => useServiceFocusFromUrl(visual), "/m?serviceId=svc");
    await frames();
    expect(focus).toHaveBeenCalledWith(expect.anything(), visual, ["b"]);
  });

  it("waits, keeping the param, while none of its elements is drawn yet", async () => {
    flow.diagram = withService();
    const { result } = mount(() => useServiceFocusFromUrl(visual), "/m?serviceId=svc");
    await frames();
    expect(focus).not.toHaveBeenCalled();
    expect(result.current.search).toBe("?serviceId=svc");
  });

  it("tells the user and clears the param when no element uses the service", async () => {
    flow.diagram = withService();
    const { result } = mount(() => useServiceFocusFromUrl(visual), "/m?serviceId=nobody");
    await frames();
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(focus).not.toHaveBeenCalled();
    expect(result.current.search).toBe("");
  });

  it("does nothing without a serviceId or a diagram", async () => {
    flow.diagram = withService();
    mount(() => useServiceFocusFromUrl(visual), "/m");
    flow.diagram = null;
    mount(() => useServiceFocusFromUrl(visual), "/m?serviceId=svc");
    await frames();
    expect(focus).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });
});
