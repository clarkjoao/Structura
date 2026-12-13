import { beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ReactFlowProvider } from "@xyflow/react";
import i18n from "@/infrastructure/i18n";
import { createTestDiagramStore } from "@/features/diagram/store/test-utils";
import { useDiagramStore, type ComponentType, type Diagram } from "@/features/diagram";
import ElementPanel from "./index";
import { PanelSourceProvider } from "./PanelSourceProvider";

/** What a panel must never offer a reader: a way to type, pick or press a writing control. */
const WRITE_CONTROL_NAMES =
  /remove|delete|duplicate|group|add |\+ |swap|apply|discard|format|replace|choose|create|keep|take/i;

function expectNoWriteControls(container: HTMLElement) {
  // The JSON editor is read-only rather than absent: a reader still reads it.
  const fields = [...container.querySelectorAll("input, textarea, select")].filter(
    (field) => !(field instanceof HTMLTextAreaElement && field.readOnly),
  );
  expect(fields).toHaveLength(0);
  const writing = [...container.querySelectorAll("button")].filter((button) => {
    const name = button.getAttribute("aria-label") ?? button.getAttribute("title") ?? "";
    return WRITE_CONTROL_NAMES.test(name) || WRITE_CONTROL_NAMES.test(button.textContent ?? "");
  });
  expect(writing.map((button) => button.outerHTML)).toEqual([]);
}

function build() {
  const store = createTestDiagramStore();
  const created = store.getState().addDiagram("Shared checkout", "container");
  store.getState().openDiagram(created.id);
  store.getState().updateDiagramDescription(created.id, "How orders are paid");
  const api = store.getState().addComponent("container", "Orders API", null, { x: 0, y: 0 });
  store.getState().updateComponent(api.id, {
    description: "Takes orders",
    technology: "Kong",
    tags: ["edge"],
  });
  const db = store.getState().addComponent("system", "Orders DB", null, { x: 300, y: 0 });
  const conn = store.getState().addConnection(api.id, db.id, "reads", undefined, {});
  const extra: Record<string, string> = {};
  for (const type of ["endpoint", "db-table", "api-group", "json-viewer", "svg"] as const) {
    const el = store.getState().addComponent(type as ComponentType, `a ${type}`, null);
    extra[type] = el.id;
  }
  const diagram: Diagram = store.getState().diagrams[created.id];
  return { diagram, api, db, conn, extra };
}

function mount(diagram: Diagram, selection: { element?: string; edge?: string }) {
  return render(
    <ReactFlowProvider>
      <PanelSourceProvider diagram={diagram}>
        <ElementPanel
          selectedElementId={selection.element ?? null}
          selectedEdgeId={selection.edge ?? null}
          onClose={() => undefined}
        />
      </PanelSourceProvider>
    </ReactFlowProvider>,
  );
}

describe("the inspector, read-only", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    cleanup();
  });

  it("shows an element's values as text, from the diagram it was handed", () => {
    const { diagram, api } = build();
    // The workspace store is empty: the panel can only be reading the source.
    expect(Object.keys(useDiagramStore.getState().diagrams)).not.toContain(diagram.id);
    const { container } = mount(diagram, { element: api.id });
    expect(screen.getByText("Orders API")).toBeTruthy();
    expect(screen.getByText("Kong")).toBeTruthy();
    expect(screen.getByText("Takes orders")).toBeTruthy();
    expectNoWriteControls(container);
  });

  it("shows a connection as text", () => {
    const { diagram, conn } = build();
    const { container } = mount(diagram, { edge: conn!.id });
    expect(screen.getByText("reads")).toBeTruthy();
    expectNoWriteControls(container);
  });

  it("shows the diagram's own panel when nothing is selected", () => {
    const { diagram } = build();
    const { container } = mount(diagram, {});
    expect(screen.getByText("Shared checkout")).toBeTruthy();
    expect(screen.getByText("How orders are paid")).toBeTruthy();
    expectNoWriteControls(container);
  });

  it.each(["endpoint", "db-table", "api-group", "json-viewer", "svg"])(
    "offers no write control on a %s",
    (type) => {
      const { diagram, extra } = build();
      const { container } = mount(diagram, { element: extra[type] });
      expectNoWriteControls(container);
    },
  );

  it("never writes: the diagram is the same afterwards", () => {
    const { diagram, api, conn, extra } = build();
    const before = JSON.stringify(diagram);
    for (const selection of [
      { element: api.id },
      { edge: conn!.id },
      {},
      ...Object.values(extra).map((element) => ({ element })),
    ]) {
      mount(diagram, selection);
      cleanup();
    }
    expect(JSON.stringify(diagram)).toBe(before);
  });
});
