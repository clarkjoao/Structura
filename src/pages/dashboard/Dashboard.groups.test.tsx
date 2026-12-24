import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { Diagram } from "@/features/diagram";
import { useDiagramStore } from "@/features/diagram";
import { TooltipProvider } from "@/components/ui/tooltip";
import DashboardPage from "./index";
import { readCollapsedGroups, writeGroupBy } from "./dashboardPrefs";
import { groupDiagrams } from "./groupDiagrams";

beforeAll(() => {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

function diagram(id: string, name: string, domain?: string, level = "container"): Diagram {
  return {
    id,
    name,
    level,
    domain,
    folderId: null,
    createdAt: 0,
    updatedAt: 0,
    snapshot: { components: {}, connections: {}, flows: {}, iconLibrary: {} },
    nodeLayouts: {},
    edgeLayouts: {},
    viewport: { x: 0, y: 0, zoom: 1 },
    scenes: {},
  } as unknown as Diagram;
}

const DIAGRAMS = {
  d1: diagram("d1", "Checkout", "Payments"),
  d2: diagram("d2", "Billing", "Payments"),
  d3: diagram("d3", "Search", "Catalog", "context"),
  d4: diagram("d4", "Loose"),
};

// The domain filter chips are buttons with the same names; the group header is the one with aria-expanded.
function groupHeader(name: string): HTMLElement {
  const header = screen
    .getAllByRole("button", { name: new RegExp(name) })
    .find((button) => button.hasAttribute("aria-expanded"));
  if (!header) throw new Error(`no group header for ${name}`);
  return header;
}

function mount() {
  useDiagramStore.setState({ diagrams: DIAGRAMS, folders: {}, activeDiagramId: null } as never);
  return render(
    <MemoryRouter initialEntries={["/workspace"]}>
      <TooltipProvider>
        <DashboardPage />
      </TooltipProvider>
    </MemoryRouter>,
  );
}

describe("groupDiagrams", () => {
  const all = Object.values(DIAGRAMS);

  it("returns no groups when not grouping", () => {
    expect(groupDiagrams(all, "none")).toEqual([]);
  });

  it("groups by domain, alphabetical, no-domain last, keeping incoming order", () => {
    const groups = groupDiagrams(all, "domain");
    expect(groups.map((g) => g.key)).toEqual(["domain:Catalog", "domain:Payments", "domain:"]);
    expect(groups[1]?.diagrams.map((d) => d.id)).toEqual(["d1", "d2"]);
  });

  it("groups by level in C4 order", () => {
    expect(groupDiagrams(all, "level").map((g) => g.key)).toEqual([
      "level:context",
      "level:container",
    ]);
  });
});

describe("Dashboard grouping", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders flat when group-by is none", () => {
    mount();
    expect(document.querySelector("section[aria-label]")).toBeNull();
    expect(screen.getByText("Checkout")).toBeTruthy();
  });

  it("collapses a group, persists it, and restores it on remount", () => {
    writeGroupBy("domain");
    const { unmount } = mount();
    const header = groupHeader("Payments");
    expect(header.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(header);
    expect(screen.queryByText("Checkout")).toBeNull();
    expect(screen.getByText("Search")).toBeTruthy();
    expect(readCollapsedGroups()).toEqual(["domain:Payments"]);

    unmount();
    mount();
    expect(screen.queryByText("Checkout")).toBeNull();
    expect(groupHeader("Payments").getAttribute("aria-expanded")).toBe("false");
  });

  it("selects only the diagrams on screen and flags hidden selections", () => {
    writeGroupBy("domain");
    mount();
    fireEvent.click(groupHeader("Payments"));
    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    expect(screen.getByText("2 items selected")).toBeTruthy();

    // Folding a group that holds selected diagrams says how many it hides.
    fireEvent.click(groupHeader("Catalog"));
    expect(screen.getByText("1 selected")).toBeTruthy();
  });
});
