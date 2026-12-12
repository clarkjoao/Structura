import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n from "@/infrastructure/i18n";
import { useDiagramStore, type Component, type Diagram, type Flow } from "@/features/diagram";
import { ViewerCanvas } from "./components/ViewerCanvas";

/**
 * The viewer's panel rail: the editor's inspector, read-only, on a diagram that came in a link.
 * The same jsdom measurement stubs as the reading tests: without them React Flow draws nothing
 * and every assertion would pass over an empty canvas.
 */
beforeAll(async () => {
  // The inspector loads on first use; under a busy run that import outlasts a `findBy`.
  await import("./components/ViewerInspector");
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    private readonly cb: (entries: unknown[], self: unknown) => void;
    constructor(cb: (entries: unknown[], self: unknown) => void) {
      this.cb = cb;
    }
    observe(element: Element): void {
      this.cb([{ target: element, contentRect: { width: 1200, height: 800 } }], this);
    }
    unobserve(): void {}
    disconnect(): void {}
  };
  (globalThis as unknown as { DOMMatrixReadOnly: unknown }).DOMMatrixReadOnly = class {
    m22 = 1;
  };
  const rect = {
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 1200,
    bottom: 800,
    width: 1200,
    height: 800,
    toJSON() {},
  };
  HTMLElement.prototype.getBoundingClientRect = () => rect as DOMRect;
  Object.defineProperties(HTMLElement.prototype, {
    offsetWidth: { get: () => 200, configurable: true },
    offsetHeight: { get: () => 100, configurable: true },
  });
});

const component = (id: string, name: string, extra: object = {}) =>
  ({ id, name, type: "container", parentId: null, ...extra }) as unknown as Component;

function sharedDiagram(): Diagram {
  return {
    id: "shared-1",
    name: "Shared checkout",
    description: "How orders are paid",
    level: "container",
    createdAt: 0,
    updatedAt: 0,
    snapshot: {
      components: {
        c1: component("c1", "Orders API", { technology: "Kong", description: "Takes orders" }),
        c2: component("c2", "Ledger"),
      },
      connections: {
        e1: { id: "e1", sourceId: "c1", targetId: "c2", label: "writes", technology: "gRPC" },
      },
      flows: {},
      iconLibrary: {},
    },
    nodeLayouts: {
      c1: { elementId: "c1", x: 0, y: 0 },
      c2: { elementId: "c2", x: 300, y: 0 },
    },
    edgeLayouts: {},
    viewport: { x: 0, y: 0, zoom: 1 },
    versions: {},
    activeVersionId: null,
  } as unknown as Diagram;
}

const CHECKOUT: Flow = {
  id: "f1",
  name: "Checkout",
  description: "From cart to paid",
  tags: ["payments"],
  mermaid: "",
  diagramId: "shared-1",
  entryStepId: "s1",
  steps: {
    s1: { id: "s1", type: "action", componentId: "c1", title: "The ask" },
  },
} as unknown as Flow;

function withFlows(): Diagram {
  const diagram = sharedDiagram();
  diagram.snapshot.flows = { f1: CHECKOUT };
  return diagram;
}

function open(diagram: Diagram, sidePanels: boolean) {
  return render(
    <MemoryRouter>
      <ViewerCanvas diagram={diagram} showOpenInStructuraButton={false} sidePanels={sidePanels} />
    </MemoryRouter>,
  );
}

const node = (id: string) =>
  document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!;
const inspectorButton = () => screen.getByRole("button", { name: "Properties" });

describe("the viewer's panel rail", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("draws the diagram's nodes at all", async () => {
    open(sharedDiagram(), true);
    await waitFor(() => expect(node("c1")).toBeTruthy());
  });

  it("is not there without the prop", async () => {
    open(sharedDiagram(), false);
    await waitFor(() => expect(node("c1")).toBeTruthy());
    expect(screen.queryByTestId("viewer-side-panels")).not.toBeInTheDocument();
  });

  it("starts folded, with the rail on the right edge", async () => {
    open(sharedDiagram(), true);
    await waitFor(() => expect(node("c1")).toBeTruthy());
    expect(screen.getByTestId("viewer-side-panels")).toBeInTheDocument();
    expect(inspectorButton().getAttribute("aria-pressed")).toBe("false");
  });

  it("shows the clicked element's panel as text, from the shared diagram", async () => {
    open(sharedDiagram(), true);
    await waitFor(() => expect(node("c1")).toBeTruthy());
    // Nothing of this diagram is in the reader's workspace.
    expect(Object.keys(useDiagramStore.getState().diagrams)).not.toContain("shared-1");

    fireEvent.click(node("c1"));

    expect(await screen.findByRole("heading", { name: "Orders API" })).toBeInTheDocument();
    const panel = screen.getByTestId("viewer-side-panels");
    expect(within(panel).getByText("Kong")).toBeInTheDocument();
    expect(within(panel).getByText("Takes orders")).toBeInTheDocument();
    expect(panel.querySelectorAll("input, textarea, select")).toHaveLength(0);
    expect(inspectorButton().getAttribute("aria-pressed")).toBe("true");
  });

  it("folds and unfolds with the rail button", async () => {
    open(sharedDiagram(), true);
    await waitFor(() => expect(node("c1")).toBeTruthy());
    fireEvent.click(node("c1"));
    await screen.findByRole("heading", { name: "Orders API" });

    fireEvent.click(inspectorButton());
    expect(screen.queryByRole("heading", { name: "Orders API" })).not.toBeInTheDocument();

    fireEvent.click(inspectorButton());
    expect(await screen.findByRole("heading", { name: "Orders API" })).toBeInTheDocument();
  });

  it("shows the diagram's own panel when the pane is clicked", async () => {
    open(sharedDiagram(), true);
    await waitFor(() => expect(node("c1")).toBeTruthy());
    fireEvent.click(node("c1"));
    await screen.findByRole("heading", { name: "Orders API" });

    fireEvent.click(document.querySelector(".react-flow__pane")!);

    expect(await screen.findByRole("heading", { name: "Shared checkout" })).toBeInTheDocument();
    expect(
      within(screen.getByTestId("viewer-side-panels")).getByText("How orders are paid"),
    ).toBeInTheDocument();
  });

  it("goes to a peer from the Connections tab, and back", async () => {
    open(sharedDiagram(), true);
    await waitFor(() => expect(node("c1")).toBeTruthy());
    fireEvent.click(node("c1"));
    await screen.findByRole("heading", { name: "Orders API" });

    fireEvent.click(screen.getByTestId("element-tab-connections"));
    fireEvent.click(await screen.findByRole("button", { name: "Go to Ledger" }));

    expect(await screen.findByRole("heading", { name: "Ledger" })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("focus-trail-back"));
    expect(await screen.findByRole("heading", { name: "Orders API" })).toBeInTheDocument();
  });

  it("shows the shared diagram even when the reader's workspace holds the same id", async () => {
    const own = { ...sharedDiagram(), name: "The reader's own copy" };
    useDiagramStore.setState((state) => {
      state.diagrams["shared-1"] = own;
    });
    try {
      open(sharedDiagram(), true);
      await waitFor(() => expect(node("c1")).toBeTruthy());
      fireEvent.click(document.querySelector(".react-flow__pane")!);
      fireEvent.click(inspectorButton());
      expect(await screen.findByRole("heading", { name: "Shared checkout" })).toBeInTheDocument();
      expect(screen.queryByText("The reader's own copy")).not.toBeInTheDocument();
    } finally {
      useDiagramStore.setState((state) => {
        delete state.diagrams["shared-1"];
      });
    }
  });

  it("leaves the canvas the room of the rail, and of the inspector while it is open", async () => {
    open(sharedDiagram(), true);
    await waitFor(() => expect(node("c1")).toBeTruthy());
    const canvas = () => document.querySelector<HTMLElement>(".viewer-canvas")!;
    expect(canvas().style.paddingRight).toBe("40px");

    fireEvent.click(node("c1"));
    await screen.findByRole("heading", { name: "Orders API" });
    expect(parseInt(canvas().style.paddingRight, 10)).toBeGreaterThan(40);

    fireEvent.click(inspectorButton());
    expect(canvas().style.paddingRight).toBe("40px");
  });

  it("changes nothing in the reader's workspace", async () => {
    const before = JSON.stringify(useDiagramStore.getState().diagrams);
    const diagram = sharedDiagram();
    const diagramBefore = JSON.stringify(diagram);
    open(diagram, true);
    await waitFor(() => expect(node("c1")).toBeTruthy());

    fireEvent.click(node("c1"));
    await screen.findByRole("heading", { name: "Orders API" });
    fireEvent.click(node("c2"));
    fireEvent.click(document.querySelector(".react-flow__pane")!);
    fireEvent.click(inspectorButton());

    expect(JSON.stringify(useDiagramStore.getState().diagrams)).toBe(before);
    expect(JSON.stringify(diagram)).toBe(diagramBefore);
  });

  describe("the flows panel", () => {
    const flowsButton = () => screen.getByRole("button", { name: "Flows" });

    it("has no Flows button on a diagram without flows", async () => {
      open(sharedDiagram(), true);
      await waitFor(() => expect(node("c1")).toBeTruthy());
      expect(screen.queryByRole("button", { name: "Flows" })).not.toBeInTheDocument();
    });

    it("lists the flows, read-only", async () => {
      open(withFlows(), true);
      await waitFor(() => expect(node("c1")).toBeTruthy());

      fireEvent.click(flowsButton());

      const card = await screen.findByTestId("flow-card");
      expect(within(card).getByText("Checkout")).toBeInTheDocument();
      expect(within(card).getByText("From cart to paid")).toBeInTheDocument();
      const panel = screen.getByTestId("flows-panel");
      expect(within(panel).queryByText(/New flow|Import/)).not.toBeInTheDocument();
      expect(panel.querySelector("[title='Edit']")).toBeNull();
    });

    it("plays a flow, and the list steps aside for the reading", async () => {
      open(withFlows(), true);
      await waitFor(() => expect(node("c1")).toBeTruthy());
      fireEvent.click(flowsButton());
      const card = await screen.findByTestId("flow-card");

      fireEvent.click(within(card).getByRole("button", { name: /Checkout/ }));

      expect(await screen.findByTestId("flow-reading-rail")).toBeInTheDocument();
      expect(screen.queryByTestId("flows-panel")).not.toBeInTheDocument();
    });

    it("keeps one docked panel at a time", async () => {
      open(withFlows(), true);
      await waitFor(() => expect(node("c1")).toBeTruthy());
      fireEvent.click(node("c1"));
      await screen.findByRole("heading", { name: "Orders API" });

      fireEvent.click(flowsButton());

      expect(await screen.findByTestId("flows-panel")).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Orders API" })).not.toBeInTheDocument();

      fireEvent.click(inspectorButton());
      expect(await screen.findByRole("heading", { name: "Orders API" })).toBeInTheDocument();
      expect(screen.queryByTestId("flows-panel")).not.toBeInTheDocument();
    });
  });
});
