import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "@/infrastructure/i18n";
import { EmbedPreview } from "./EmbedPreview";
import { LOAD_GRAPH, PROBE, SEARCH, SELECT, THEME, postToHost } from "./protocol";

vi.mock("./protocol", async (original) => ({
  ...(await original<typeof import("./protocol")>()),
  postToHost: vi.fn(),
}));

beforeAll(() => {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    private readonly cb: (entries: unknown[], self: unknown) => void;
    constructor(cb: (entries: unknown[], self: unknown) => void) {
      this.cb = cb;
    }
    observe(element: Element): void {
      this.cb([{ target: element, contentRect: { width: 200, height: 100 } }], this);
    }
    unobserve(): void {}
    disconnect(): void {}
  };
  (globalThis as unknown as { DOMMatrixReadOnly: unknown }).DOMMatrixReadOnly = class {
    m22 = 1;
  };
});
beforeEach(async () => {
  await i18n.changeLanguage("en");
  vi.mocked(postToHost).mockClear();
});

/** The embedding page: the preview only listens to `window.parent`, so the tests sit in a frame. */
const host = { postMessage: vi.fn() } as unknown as Window;
Object.defineProperty(window, "parent", { value: host, configurable: true });

const send = (data: object) =>
  act(() => {
    window.dispatchEvent(new MessageEvent("message", { data, source: host }));
  });

/**
 * What the VSCode extension and every other host sees back from the preview for the sequence it
 * sends (theme, graph, select, search, probe, a click and a double-click). ADR-0020 moves the viewer
 * under the preview; this is what must not change while it moves.
 */
describe("the preview needs no router", () => {
  it("draws a graph with nothing above it", async () => {
    render(<EmbedPreview />);
    await send({
      type: LOAD_GRAPH,
      components: [{ key: "a", name: "orders", type: "container", x: 0, y: 0 }],
      connections: [],
    });
    expect(await screen.findByText("orders", {}, { timeout: 8000 })).toBeTruthy();
  });
});

describe("the host contract of the preview, as the VSCode extension drives it", () => {
  it("posts the same messages back", async () => {
    render(<EmbedPreview />, { wrapper: MemoryRouter });
    await send({ type: THEME, theme: "dark" });
    await send({
      type: LOAD_GRAPH,
      components: [
        { key: "a", name: "orders", type: "container", x: 0, y: 0 },
        { key: "b", name: "billing", type: "container", x: 400, y: 0 },
      ],
      connections: [{ source: "a", target: "b", label: "bills" }],
    });
    await screen.findByText("orders", {}, { timeout: 8000 });
    await send({ type: SELECT, element: { kind: "component", key: "b" } });
    await send({ type: SEARCH });
    await send({ type: PROBE });
    fireEvent.click(screen.getByText("orders"));
    fireEvent.doubleClick(screen.getByText("orders"));
    await new Promise((r) => setTimeout(r, 100));
    const posted = vi.mocked(postToHost).mock.calls.map((call) => call[0]);
    // Ordered by type: RENDERED waits two animation frames, so its place among the others varies.
    const byType = [...posted].sort((a, b) => a.type.localeCompare(b.type));
    expect(byType).toEqual([
      { type: "STRUCTURA_OPEN", element: { kind: "component", key: "a" } },
      {
        type: "STRUCTURA_PROBE_RESULT",
        viewport: "translate(0px,0px) scale(1)",
        searchOpen: true,
        visible: true,
        blocked: false,
        selected: ["b"],
      },
      { type: "STRUCTURA_READY" },
      { type: "STRUCTURA_RENDERED", nodes: 2, arranged: false },
      { type: "STRUCTURA_REVEAL", element: { kind: "component", key: "a" } },
    ]);
  });
});
