import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Diagram } from "@/features/diagram/model";
import { SEED_DIAGRAMS } from "@/fixtures/seeds";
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

const diagram: Diagram = Object.values(SEED_DIAGRAMS)[0];

/** What is inside the viewer's shadow root: the host element is the only thing in the page. */
const shadow = (container: HTMLElement): ShadowRoot => {
  const root = container.firstElementChild?.shadowRoot;
  if (!root) throw new Error("no shadow root");
  return root;
};

describe("a diagram that cannot be drawn", () => {
  it("shows a message in the viewer's own language and tells the host, once", async () => {
    const onError = vi.fn();
    const bad = JSON.parse('{"snapshot":{}}');
    const { container, rerender } = render(
      <StructuraView diagram={bad} locale="pt-BR" onError={onError} />,
    );
    const alert = await vi.waitFor(() => {
      const found = shadow(container).querySelector("[role=alert]");
      if (!found) throw new Error("not yet");
      return found;
    });
    expect(alert.textContent).toContain("Não foi possível mostrar este diagrama");
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ kind: "invalid-diagram" }));
    rerender(<StructuraView diagram={bad} locale="pt-BR" onError={onError} />);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});

describe("a render that throws", () => {
  it("becomes onError and a message, and recovers when the diagram changes", () => {
    const onError = vi.fn();
    const Boom = ({ explode }: { explode: boolean }) => {
      if (explode) throw new Error("boom");
      return <p>fine</p>;
    };
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const { rerender } = render(
      <ViewerErrorBoundary resetKey="a" onError={onError}>
        <Boom explode />
      </ViewerErrorBoundary>,
    );
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "render", message: "boom" }),
    );
    rerender(
      <ViewerErrorBoundary resetKey="b" onError={onError}>
        <Boom explode={false} />
      </ViewerErrorBoundary>,
    );
    expect(screen.getByText("fine")).toBeTruthy();
    quiet.mockRestore();
  });
});

describe("the font", () => {
  it("is the host's choice: none shipped, a fontFamily prop applied inside the shadow root", async () => {
    const { container } = render(<StructuraView diagram={diagram} fontFamily="Georgia, serif" />);
    const surface = await vi.waitFor(() => {
      const found = shadow(container).querySelector<HTMLElement>(".structura-view");
      if (!found) throw new Error("not yet");
      return found;
    });
    expect(surface.style.fontFamily).toContain("Georgia");
    expect(surface.style.getPropertyValue("--font-sans")).toContain("Georgia");
  });
});
