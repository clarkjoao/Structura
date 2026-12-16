import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n from "@/infrastructure/i18n";
import type { Component, Connection, Diagram, Flow, FlowStep } from "@/features/diagram";
import { ViewerCanvas } from "./components/ViewerCanvas";
import { LegendMemoryContext } from "./legendMemory";
import { kvLegendMemory } from "./host/kvLegendMemory";
import type { LegendHostMode, LegendSurface } from "./components/ViewerLegendOverlay";
import { LEGEND_NODE_ID } from "@/features/canvas/core/legendNode";

beforeAll(() => {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    private readonly cb: (entries: unknown[], self: unknown) => void;
    constructor(cb: (entries: unknown[], self: unknown) => void) {
      this.cb = cb;
    }
    observe(element: Element): void {
      this.cb([{ target: element, contentRect: { width: 800, height: 600 } }], this);
    }
    unobserve(): void {}
    disconnect(): void {}
  };
  (globalThis as unknown as { DOMMatrixReadOnly: unknown }).DOMMatrixReadOnly = class {
    m22 = 1;
  };
  const rect = { x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, width: 800, height: 600 };
  HTMLElement.prototype.getBoundingClientRect = () => rect as DOMRect;
  Object.defineProperties(HTMLElement.prototype, {
    offsetWidth: { get: () => 800, configurable: true },
    offsetHeight: { get: () => 600, configurable: true },
  });
});

beforeEach(async () => {
  await i18n.changeLanguage("en");
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
});

const system = (id: string) =>
  ({ id, type: "system", name: id, description: "", parentId: null }) as unknown as Component;

const READING: Flow = {
  id: "f1",
  name: "Read",
  mermaid: "",
  diagramId: "d1",
  entryStepId: "s1",
  steps: { s1: { id: "s1", type: "action", title: "first" } as FlowStep },
};

/** A, B, C in a row; `connections` between them. */
function diagramWith(
  connections: Array<Partial<Connection>>,
  extra: Partial<Diagram> & { flows?: Flow[] } = {},
): Diagram {
  const { flows = [], ...rest } = extra;
  const ends: Array<[string, string]> = [
    ["a", "b"],
    ["b", "c"],
    ["a", "c"],
  ];
  return {
    id: "d1",
    name: "D",
    level: "container",
    createdAt: 0,
    updatedAt: 0,
    snapshot: {
      components: { a: system("a"), b: system("b"), c: system("c") },
      connections: Object.fromEntries(
        connections.map((c, i) => [
          `e${i}`,
          {
            id: `e${i}`,
            sourceId: ends[i]![0],
            targetId: ends[i]![1],
            label: "",
            ...c,
          },
        ]),
      ),
      flows: Object.fromEntries(flows.map((f) => [f.id, f])),
      iconLibrary: {},
    },
    nodeLayouts: {
      a: { elementId: "a", x: 0, y: 0, width: 200, height: 100 },
      b: { elementId: "b", x: 400, y: 0, width: 200, height: 100 },
      c: { elementId: "c", x: 800, y: 0, width: 200, height: 100 },
    },
    edgeLayouts: {},
    viewport: { x: 0, y: 0, zoom: 1 },
    ...rest,
  } as unknown as Diagram;
}

const TWO_KINDS = [
  { kind: "call", technology: "HTTP" },
  { kind: "event", technology: "Kafka", interaction: "async" },
] as Array<Partial<Connection>>;

function open(
  diagram: Diagram,
  options: { surface?: LegendSurface; hostMode?: LegendHostMode; initialFlowId?: string } = {},
) {
  return render(
    <LegendMemoryContext.Provider value={kvLegendMemory}>
      <MemoryRouter>
        <ViewerCanvas
          diagram={diagram}
          showOpenInStructuraButton={false}
          legendSurface={options.surface}
          legendHostMode={options.hostMode}
          initialFlowId={options.initialFlowId ?? null}
        />
      </MemoryRouter>
    </LegendMemoryContext.Provider>,
  );
}

const overlay = () => screen.queryByTestId("viewer-legend");
const toggle = () => screen.queryByTestId("viewer-legend-toggle");
const entry = (name: string) => screen.getByRole("button", { name });
const edgeClasses = () =>
  [...document.querySelectorAll(".react-flow__edge")].map((el) => ({
    id: el.getAttribute("data-id"),
    hit: el.classList.contains("legend-hit"),
    dim: el.classList.contains("legend-dim"),
  }));

describe("the viewer's legend overlay", () => {
  it("automatic: shown with two entries, and no legend node on the canvas", () => {
    open(diagramWith(TWO_KINDS));
    expect(overlay()).toBeTruthy();
    expect(entry("Call · HTTP")).toBeTruthy();
    expect(entry("Event · Kafka")).toBeTruthy();
    expect(document.querySelector(`[data-id="${LEGEND_NODE_ID}"]`)).toBeNull();
    expect(screen.queryByTestId("diagram-legend")).toBeNull();
  });

  it("automatic: nothing with a single entry", () => {
    open(diagramWith([{ kind: "call" }, { kind: "call" }]));
    expect(overlay()).toBeNull();
    expect(toggle()).toBeNull();
  });

  it("never: nothing at all, not even the button", () => {
    open(diagramWith(TWO_KINDS, { showLegend: false }));
    expect(overlay()).toBeNull();
    expect(toggle()).toBeNull();
  });

  it("always: shown even with one entry", () => {
    open(diagramWith([{ kind: "call" }], { showLegend: true }));
    expect(overlay()).toBeTruthy();
  });

  it("an entry the author hid is not shown, and does not count toward automatic", () => {
    const probe = open(diagramWith(TWO_KINDS));
    const keys = [...document.querySelectorAll("[data-testid=legend-entry]")].length;
    expect(keys).toBe(2);
    probe.unmount();
    // Hide the Kafka entry by its signature (dashed, the async one).
    const hiddenKey = "default|dashed|1|still|none|arrowclosed";
    open(diagramWith(TWO_KINDS, { legendOverrides: { [hiddenKey]: { hidden: true } } }));
    expect(overlay()).toBeNull();
  });

  it("uses the author's name for an entry", () => {
    const key = "default|solid|1|still|none|arrowclosed";
    open(diagramWith(TWO_KINDS, { legendOverrides: { [key]: { label: "REST calls" } } }));
    expect(entry("REST calls")).toBeTruthy();
  });

  describe("collapse", () => {
    it("collapses to one button, remembered across a reload, the diagram untouched", () => {
      const diagram = diagramWith(TWO_KINDS);
      const before = JSON.stringify(diagram);
      const first = open(diagram);
      fireEvent.click(screen.getByRole("button", { name: "Hide legend" }));
      expect(overlay()).toBeNull();
      expect(toggle()).toBeTruthy();
      first.unmount();
      open(diagram);
      expect(toggle()).toBeTruthy();
      fireEvent.click(toggle()!);
      expect(overlay()).toBeTruthy();
      expect(JSON.stringify(diagram)).toBe(before);
    });

    it("remembers nothing when the host provides no memory", () => {
      const diagram = diagramWith(TWO_KINDS);
      const bare = render(
        <MemoryRouter>
          <ViewerCanvas diagram={diagram} showOpenInStructuraButton={false} />
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByRole("button", { name: "Hide legend" }));
      expect(toggle()).toBeTruthy();
      bare.unmount();
      render(
        <MemoryRouter>
          <ViewerCanvas diagram={diagram} showOpenInStructuraButton={false} />
        </MemoryRouter>,
      );
      expect(overlay()).toBeTruthy();
    });

    it("still collapses when storage throws", () => {
      const getItem = Storage.prototype.getItem;
      const setItem = Storage.prototype.setItem;
      Storage.prototype.getItem = () => {
        throw new Error("blocked");
      };
      Storage.prototype.setItem = () => {
        throw new Error("blocked");
      };
      try {
        open(diagramWith(TWO_KINDS));
        expect(overlay()).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Hide legend" }));
        expect(toggle()).toBeTruthy();
      } finally {
        Storage.prototype.getItem = getItem;
        Storage.prototype.setItem = setItem;
      }
    });

    it("starts collapsed in the embed", () => {
      open(diagramWith(TWO_KINDS), { surface: "embed" });
      expect(overlay()).toBeNull();
      expect(toggle()).toBeTruthy();
    });

    it("the host sets the state, and its off removes the legend", () => {
      const view = open(diagramWith(TWO_KINDS), { surface: "embed", hostMode: "open" });
      expect(overlay()).toBeTruthy();
      view.rerender(
        <LegendMemoryContext.Provider value={kvLegendMemory}>
          <MemoryRouter>
            <ViewerCanvas
              diagram={diagramWith(TWO_KINDS)}
              showOpenInStructuraButton={false}
              legendSurface="embed"
              legendHostMode="off"
            />
          </MemoryRouter>
        </LegendMemoryContext.Provider>,
      );
      expect(overlay()).toBeNull();
      expect(toggle()).toBeNull();
    });

    it("the diagram's never wins over the host's open", () => {
      open(diagramWith(TWO_KINDS, { showLegend: false }), { surface: "embed", hostMode: "open" });
      expect(overlay()).toBeNull();
    });
  });

  describe("highlight", () => {
    it("hover lights the entry's edges and dims the rest; leaving restores them", () => {
      open(diagramWith(TWO_KINDS));
      const edges = edgeClasses();
      expect(edges.length).toBe(2);
      fireEvent.mouseEnter(entry("Event · Kafka"));
      expect(edgeClasses()).toEqual([
        { id: "e0", hit: false, dim: true },
        { id: "e1", hit: true, dim: false },
      ]);
      fireEvent.mouseLeave(entry("Event · Kafka"));
      expect(edgeClasses().every((e) => !e.hit && !e.dim)).toBe(true);
    });

    it("a click pins it, Esc clears it", () => {
      open(diagramWith(TWO_KINDS));
      fireEvent.click(entry("Event · Kafka"));
      fireEvent.mouseLeave(entry("Event · Kafka"));
      expect(entry("Event · Kafka").getAttribute("aria-pressed")).toBe("true");
      const pinned = edgeClasses();
      expect(pinned.find((e) => e.id === "e1")?.hit).toBe(true);
      act(() => {
        fireEvent.keyDown(window, { key: "Escape" });
      });
      expect(entry("Event · Kafka").getAttribute("aria-pressed")).toBe("false");
      expect(edgeClasses().every((e) => !e.hit && !e.dim)).toBe(true);
    });

    it("keyboard focus lights it like hover", () => {
      open(diagramWith(TWO_KINDS));
      fireEvent.focus(entry("Call · HTTP"));
      const edges = edgeClasses();
      expect(edges.find((e) => e.id === "e0")?.hit).toBe(true);
      expect(entry("Call · HTTP").className).toMatch(/bg-surface-hover/);
    });

    it("a reading clears the pin and makes the entries inert", () => {
      open(diagramWith(TWO_KINDS, { flows: [READING] }), { initialFlowId: "f1" });
      expect(edgeClasses()).toHaveLength(2);
      const kafka = entry("Event · Kafka");
      expect(kafka).toHaveProperty("disabled", true);
      fireEvent.mouseEnter(kafka);
      expect(edgeClasses().every((e) => !e.hit && !e.dim)).toBe(true);
      expect(kafka.getAttribute("aria-pressed")).toBe("false");
    });
  });
});
