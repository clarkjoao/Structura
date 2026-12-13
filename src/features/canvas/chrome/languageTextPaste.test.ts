import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDiagramStore } from "@/features/diagram";
import { registerBuiltInLanguages } from "@/features/languages/bootstrap";
import { useCanvasSelectionStore } from "../hooks/useCanvasSelectionStore";
import { pasteLanguageText } from "./languageTextPaste";

vi.mock("../layout/layoutScopedNodes", () => ({ layoutScopedNodes: vi.fn(async () => true) }));

describe("pasting a language's text on the canvas (ADR-0015)", () => {
  let diagramId: string;

  beforeEach(() => {
    registerBuiltInLanguages();
    const store = useDiagramStore.getState();
    diagramId = store.addDiagram(`Paste ${Math.random()}`, "container").id;
    store.openDiagram(diagramId);
  });
  afterEach(() => vi.clearAllMocks());

  const components = () =>
    Object.values(useDiagramStore.getState().diagrams[diagramId].snapshot.components);

  it("leaves text no language draws alone", () => {
    expect(pasteLanguageText("just a note", { x: 0, y: 0 })).toBe(false);
    expect(pasteLanguageText("   ", { x: 0, y: 0 })).toBe(false);
  });

  it("imports a Mermaid flowchart and selects what it added (spec scenario)", async () => {
    expect(pasteLanguageText("flowchart LR\n  a[API] --> b[(DB)]", { x: 10, y: 10 })).toBe(true);
    await vi.waitFor(() => expect(components()).toHaveLength(2));
    await vi.waitFor(() => expect(useCanvasSelectionStore.getState().selectedNodeIds.size).toBe(2));
    expect(
      Object.values(useDiagramStore.getState().diagrams[diagramId].snapshot.connections),
    ).toHaveLength(1);
  });

  it("consumes invalid Mermaid but draws nothing", async () => {
    expect(pasteLanguageText("flowchart LR\n  ??? not a line", { x: 0, y: 0 })).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(components()).toHaveLength(0);
  });
});
