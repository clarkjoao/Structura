import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderInEditor as render } from "./test-utils/renderInEditor";
import { ReactFlowProvider } from "@xyflow/react";
import "@/features/elements/bootstrap";
import i18n from "@/infrastructure/i18n";
import { useDiagramStore } from "@/features/diagram";
import MultiEdgePanel from "./MultiEdgePanel";

vi.mock("sonner", () => ({
  toast: { warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() },
}));

function seed() {
  const store = useDiagramStore.getState();
  const diagram = store.addDiagram("Batch", "container");
  store.openDiagram(diagram.id);
  const a = store.addComponent("system", "A", null, { x: 0, y: 0 });
  const b = store.addComponent("system", "B", null, { x: 300, y: 0 });
  const c1 = store.addConnection(a.id, b.id, "one")!;
  const c2 = store.addConnection(b.id, a.id, "two")!;
  store.updateConnection(c1.id, { interaction: "sync" });
  store.updateConnection(c2.id, { interaction: "async" });
  const read = (id: string) =>
    useDiagramStore.getState().diagrams[diagram.id].snapshot.connections[id];
  return { ids: [c1.id, c2.id], read };
}

describe("MultiEdgePanel", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("shows a mixed choice as unselected and applies a pick to every connection in one undo step", () => {
    const { ids, read } = seed();
    render(
      <ReactFlowProvider>
        <MultiEdgePanel edgeIds={ids} onClose={vi.fn()} />
      </ReactFlowProvider>,
    );
    expect(screen.getByRole("radio", { name: "Synchronous" }).getAttribute("aria-checked")).toBe(
      "false",
    );
    fireEvent.click(screen.getByRole("radio", { name: "Event" }));
    expect(ids.map((id) => read(id).kind)).toEqual(["event", "event"]);
    useDiagramStore.getState().undo();
    expect(ids.map((id) => read(id).kind)).not.toContain("event");
  });

  it("sets the data flow of every connection, and shows none chosen when they differ", () => {
    const { ids, read } = seed();
    useDiagramStore.getState().updateConnection(ids[0], { direction: "bidirectional" });
    render(
      <ReactFlowProvider>
        <MultiEdgePanel edgeIds={ids} onClose={vi.fn()} />
      </ReactFlowProvider>,
    );
    for (const name of [/To the target/, /To the source/, /Both/]) {
      expect(screen.getByRole("radio", { name }).getAttribute("aria-checked")).toBe("false");
    }
    fireEvent.click(screen.getByRole("radio", { name: /To the source/ }));
    expect(ids.map((id) => read(id).direction)).toEqual(["backward", "backward"]);
  });
});
