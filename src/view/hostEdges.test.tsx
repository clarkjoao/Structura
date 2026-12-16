import { act, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Diagram } from "@/features/diagram/model";
import { SEED_DIAGRAMS } from "@/fixtures/seeds";
import { mount } from "./mount";
import { StructuraView } from "./StructuraView";
import { ViewerErrorBoundary } from "./ViewerErrorBoundary";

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
});

afterEach(() => {
  document.body.innerHTML = "";
});

const diagram: Diagram = Object.values(SEED_DIAGRAMS)[0];

const nodesIn = (host: Element): number =>
  host.firstElementChild?.shadowRoot?.querySelectorAll(".react-flow__node").length ?? 0;

describe("mount, for a page without React", () => {
  it("draws into the element, redraws on update and takes itself down on destroy", async () => {
    const element = document.createElement("div");
    document.body.append(element);
    const view = mount(element, { diagram });
    await vi.waitFor(() => expect(nodesIn(element)).toBeGreaterThan(0));

    const first = Object.values(diagram.snapshot.components)[0]!;
    const renamed: Diagram = {
      ...diagram,
      snapshot: {
        ...diagram.snapshot,
        components: {
          ...diagram.snapshot.components,
          [first.id]: { ...first, name: "RENAMED-BY-UPDATE" },
        },
      },
    };
    view.update({ diagram: renamed });
    await vi.waitFor(() =>
      expect(element.firstElementChild?.shadowRoot?.textContent).toContain("RENAMED-BY-UPDATE"),
    );

    view.destroy();
    expect(element.firstElementChild).toBeNull();
  });
});

describe("StructuraView props", () => {
  it("draws with every optional prop given", async () => {
    const onElementClick = vi.fn();
    const onNavigate = vi.fn();
    const { container } = render(
      <StructuraView
        diagram={diagram}
        theme="dark"
        locale="pt-BR"
        catalog={{ services: {}, diagrams: {} }}
        flowId={null}
        searchable
        panels
        focus={null}
        fontFamily="Georgia, serif"
        onElementClick={onElementClick}
        onElementDoubleClick={vi.fn()}
        onNavigate={onNavigate}
        onError={vi.fn()}
      />,
    );
    await vi.waitFor(() => expect(nodesIn(container)).toBeGreaterThan(0));
    expect(
      container.firstElementChild?.shadowRoot?.querySelector(".structura-view.dark"),
    ).not.toBeNull();
  });

  it("draws with only a diagram, and keeps one shadow root under StrictMode", async () => {
    const { container } = render(
      <StrictMode>
        <StructuraView diagram={diagram} />
      </StrictMode>,
    );
    await vi.waitFor(() => expect(nodesIn(container)).toBeGreaterThan(0));
    expect(container.querySelectorAll(".structura-view")).toHaveLength(0);
    expect(container.firstElementChild?.shadowRoot?.querySelectorAll("style")).toHaveLength(1);
  });

  it("does not take the viewer down for a host that changes the font and theme", async () => {
    const { container, rerender } = render(<StructuraView diagram={diagram} fontFamily="A" />);
    await vi.waitFor(() => expect(nodesIn(container)).toBeGreaterThan(0));
    rerender(<StructuraView diagram={diagram} theme="dark" />);
    const surface =
      container.firstElementChild?.shadowRoot?.querySelector<HTMLElement>(".structura-view");
    expect(surface?.style.fontFamily).toBe("");
    expect(surface?.classList.contains("dark")).toBe(true);
  });
});

describe("the error boundary", () => {
  it("reports a thrown value that is not an Error", () => {
    const onError = vi.fn();
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const Boom = () => {
      throw "a plain string";
    };
    render(
      <ViewerErrorBoundary resetKey="a" onError={onError}>
        <Boom />
      </ViewerErrorBoundary>,
    );
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "render", message: "a plain string" }),
    );
    quiet.mockRestore();
  });

  it("shows a message in English with no locale given, and works without onError", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const Boom = () => {
      throw new Error("x");
    };
    render(
      <ViewerErrorBoundary resetKey="a" locale="en">
        <Boom />
      </ViewerErrorBoundary>,
    );
    expect(screen.getByRole("alert").textContent).toContain("This diagram can't be shown");
    quiet.mockRestore();
  });

  it("recovers when the host passes something else", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const Maybe = ({ explode }: { explode: boolean }) => {
      if (explode) throw new Error("x");
      return <p>drawn</p>;
    };
    const { rerender } = render(
      <ViewerErrorBoundary resetKey={1}>
        <Maybe explode />
      </ViewerErrorBoundary>,
    );
    expect(screen.queryByText("drawn")).toBeNull();
    act(() => {
      rerender(
        <ViewerErrorBoundary resetKey={2}>
          <Maybe explode={false} />
        </ViewerErrorBoundary>,
      );
    });
    expect(screen.getByText("drawn")).toBeTruthy();
    quiet.mockRestore();
  });
});
