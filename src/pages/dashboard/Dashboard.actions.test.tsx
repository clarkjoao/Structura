import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { Diagram } from "@/features/diagram";
import { useDiagramStore } from "@/features/diagram";
import { TooltipProvider } from "@/components/ui/tooltip";
import DashboardPage from "./index";

beforeAll(() => {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

function diagram(id: string, name: string): Diagram {
  return {
    id,
    name,
    level: "container",
    folderId: null,
    createdAt: 0,
    updatedAt: 0,
    snapshot: {
      components: { c1: { id: "c1", type: "container", name: "api", parentId: null } },
      connections: {},
      flows: {},
      iconLibrary: {},
    },
    nodeLayouts: {},
    edgeLayouts: {},
    viewport: { x: 0, y: 0, zoom: 1 },
    scenes: {},
  } as unknown as Diagram;
}

function diagramsInStore(): Diagram[] {
  return Object.values(useDiagramStore.getState().diagrams);
}

function mount(extra: Record<string, Diagram> = {}) {
  useDiagramStore.setState({
    diagrams: { d1: diagram("d1", "Checkout"), ...extra },
    folders: {
      f1: { id: "f1", name: "Payments", parentId: null, createdAt: 0 },
    },
    activeDiagramId: null,
  } as never);
  return render(
    <MemoryRouter initialEntries={["/workspace"]}>
      <TooltipProvider>
        <DashboardPage />
      </TooltipProvider>
    </MemoryRouter>,
  );
}

// f6943cfa: rename / duplicate / move / delete on a dashboard card were lost once.
describe("Dashboard diagram card actions", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("duplicates the diagram under a copy name", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    const names = diagramsInStore().map((d) => d.name);
    expect(names).toHaveLength(2);
    expect(names).toContain("Checkout (copy)");
  });

  it("renames the diagram from the rename modal", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    const dialog = screen.getByRole("dialog");
    const input = within(dialog).getAllByRole("textbox")[0]!;
    fireEvent.change(input, { target: { value: "Payment flow" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /save/i }));
    expect(useDiagramStore.getState().diagrams.d1?.name).toBe("Payment flow");
  });

  it("moves the diagram into the chosen folder", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Move" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Payments" }));
    expect(useDiagramStore.getState().diagrams.d1?.folderId).toBe("f1");
  });

  it("moves every selected diagram into the chosen folder at once", async () => {
    mount({ d2: diagram("d2", "Billing"), d3: diagram("d3", "Search") });
    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: "Move to folder" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Move 3 diagrams to folder")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Payments" }));
    const state = useDiagramStore.getState().diagrams;
    expect(["d1", "d2", "d3"].map((id) => state[id]?.folderId)).toEqual(["f1", "f1", "f1"]);
    await waitFor(() => expect(screen.queryByText("3 items selected")).toBeNull());
  });

  it("moves selected folders with the diagrams and hides the folder itself and its descendants", async () => {
    mount();
    useDiagramStore.setState({
      folders: {
        f1: { id: "f1", name: "Payments", parentId: null, createdAt: 0 },
        f2: { id: "f2", name: "Sub", parentId: "f1", createdAt: 0 },
        f3: { id: "f3", name: "Archive", parentId: null, createdAt: 0 },
      },
    } as never);
    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    // Select the root folder cards too (ctrl-click toggles).
    fireEvent.click(screen.getAllByText("Payments").slice(-1)[0]!, { ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: "Move to folder" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Move 2 items to folder")).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: "Payments" })).toBeNull();
    expect(within(dialog).queryByRole("button", { name: "Sub" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Archive" }));
    const state = useDiagramStore.getState();
    expect(state.folders.f1?.parentId).toBe("f3");
    expect(state.folders.f2?.parentId).toBe("f1");
    expect(state.folders.f3?.parentId).toBeNull();
    expect(state.diagrams.d1?.folderId).toBe("f3");
  });

  it("deletes only after the confirmation dialog is accepted", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = screen.getByRole("alertdialog");
    expect(useDiagramStore.getState().diagrams.d1).toBeDefined();

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(useDiagramStore.getState().diagrams.d1).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const again = screen.getByRole("alertdialog");
    fireEvent.click(within(again).getByRole("button", { name: "Delete" }));
    expect(useDiagramStore.getState().diagrams.d1).toBeUndefined();
  });
});
