import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useDiagramStore } from "@/features/diagram";
import { registerBuiltInLanguages } from "@/features/languages/bootstrap";
import { MermaidImportSection } from "./MermaidImportSection";

vi.mock("@/features/canvas/layout/layoutScopedNodes", () => ({
  layoutScopedNodes: vi.fn(async () => true),
}));

const navigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router-dom")>()),
  useNavigate: () => navigate,
}));

function renderSection(intoActiveDiagram: boolean, onDone = vi.fn()) {
  render(
    <MemoryRouter>
      <MermaidImportSection
        intoActiveDiagram={intoActiveDiagram}
        targetFolderId={null}
        onDone={onDone}
      />
    </MemoryRouter>,
  );
  return onDone;
}

const typeText = (text: string) =>
  fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
const importButton = () => screen.getByRole("button", { name: "Import" });

describe("MermaidImportSection (ADR-0015)", () => {
  beforeEach(() => {
    registerBuiltInLanguages();
    navigate.mockClear();
  });

  it("shows the problems as you type and keeps Import off while there are errors", async () => {
    renderSection(true);
    typeText('pie\n  "a": 1');
    await waitFor(() => expect(screen.getByRole("list")).toBeInTheDocument());
    expect(importButton()).toBeDisabled();
  });

  it("on the dashboard, creates a diagram, imports into it and opens it", async () => {
    const before = Object.keys(useDiagramStore.getState().diagrams).length;
    const onDone = renderSection(false);
    typeText("flowchart LR\n  a[API] --> b[(DB)]");
    await waitFor(() => expect(importButton()).toBeEnabled());
    fireEvent.click(importButton());
    await waitFor(() => expect(onDone).toHaveBeenCalled());

    const state = useDiagramStore.getState();
    expect(Object.keys(state.diagrams)).toHaveLength(before + 1);
    const created = state.diagrams[state.activeDiagramId!];
    expect(Object.keys(created.snapshot.components)).toHaveLength(2);
    expect(navigate).toHaveBeenCalledWith(`/model/${created.id}`);
  });

  it("in the editor, imports into the open diagram", async () => {
    const store = useDiagramStore.getState();
    const diagram = store.addDiagram(`Open ${Math.random()}`, "container");
    store.openDiagram(diagram.id);
    const onDone = renderSection(true);
    typeText("sequenceDiagram\n  User->>API: login");
    await waitFor(() => expect(importButton()).toBeEnabled());
    fireEvent.click(importButton());
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const after = useDiagramStore.getState().diagrams[diagram.id];
    expect(Object.keys(after.snapshot.flows)).toHaveLength(1);
    expect(navigate).not.toHaveBeenCalled();
  });
});
