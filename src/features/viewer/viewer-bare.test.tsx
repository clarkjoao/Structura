import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import type { Diagram } from "@/features/diagram/model";
import { useDiagramStore } from "@/features/diagram/store";
import { SEED_DIAGRAMS } from "@/fixtures/seeds";
import { ViewerCanvas } from "./components/ViewerCanvas";

/**
 * The viewer as a host that is not the app mounts it (ADR-0020): no router, no editor providers, no
 * store behind it. These are the spec's scenarios for `viewer-isolation`; the import graph is
 * `viewer-isolation.guard.test.ts`.
 */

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
const firstName =
  Object.values(diagram.snapshot.components).find((component) => component.name)?.name ?? "";

describe("a viewer with nothing around it", () => {
  it("draws a diagram with no router above it", async () => {
    render(<ViewerCanvas diagram={diagram} showOpenInStructuraButton={false} />);
    expect((await screen.findAllByText(firstName, {}, { timeout: 8000 })).length).toBeGreaterThan(
      0,
    );
  });

  it("leaves the editor's store as it found it", async () => {
    const before = Object.keys(useDiagramStore.getState().diagrams);
    render(<ViewerCanvas diagram={diagram} showOpenInStructuraButton={false} />);
    await screen.findAllByText(firstName, {}, { timeout: 8000 });
    expect(Object.keys(useDiagramStore.getState().diagrams)).toEqual(before);
  });

  it("keeps two viewers apart: the inspector's remembered tab is each one's own", async () => {
    const other = { ...diagram, id: "other", name: "Other" };
    render(
      <>
        <div data-testid="first">
          <ViewerCanvas diagram={diagram} showOpenInStructuraButton={false} sidePanels />
        </div>
        <div data-testid="second">
          <ViewerCanvas diagram={other} showOpenInStructuraButton={false} sidePanels />
        </div>
      </>,
    );
    const names = await screen.findAllByText(firstName, {}, { timeout: 8000 });
    expect(names.length).toBeGreaterThanOrEqual(2);
    // Opening an element in the first viewer must not select anything in the second.
    await act(async () => {
      fireEvent.click(names[0]);
    });
    expect(screen.getByTestId("second").querySelectorAll(".react-flow__node.selected").length).toBe(
      0,
    );
  });
});
