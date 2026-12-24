import { describe, expect, it } from "vitest";
import type { Diagram } from "../../model/diagram.types";
import { createTestDiagramStore } from "../test-utils";

function importable(folderId?: string | null): Diagram {
  return {
    id: "from-file",
    name: "Shared diagram",
    level: "context",
    createdAt: 1,
    updatedAt: 1,
    snapshot: { components: {}, connections: {}, flows: {}, iconLibrary: {} },
    nodeLayouts: {},
    edgeLayouts: {},
    viewport: { x: 0, y: 0, zoom: 1 },
    ...(folderId === undefined ? {} : { folderId }),
  };
}

describe("importDiagram", () => {
  it("drops a folderId the workspace does not have, so the diagram lands at the root", () => {
    const store = createTestDiagramStore();

    const imported = store.getState().importDiagram(importable("folder-from-another-workspace"));

    expect(imported.folderId).toBeUndefined();
    expect(store.getState().diagrams[imported.id]!.folderId).toBeUndefined();
  });

  it("keeps a folderId that resolves in this workspace", () => {
    const store = createTestDiagramStore();
    const folder = store.getState().addFolder("Team", null);

    const imported = store.getState().importDiagram(importable(folder.id));

    expect(store.getState().diagrams[imported.id]!.folderId).toBe(folder.id);
  });

  it("assigns a fresh id so the source id never collides", () => {
    const store = createTestDiagramStore();

    const imported = store.getState().importDiagram(importable());

    expect(imported.id).not.toBe("from-file");
  });
});

describe("addImportedDiagram", () => {
  it("drops a folderId the workspace does not have", () => {
    const store = createTestDiagramStore();

    const imported = store.getState().addImportedDiagram(importable("ghost-folder"));

    expect(store.getState().diagrams[imported.id]!.folderId).toBeUndefined();
  });

  it("keeps the source id, unlike importDiagram", () => {
    const store = createTestDiagramStore();

    const imported = store.getState().addImportedDiagram(importable());

    expect(imported.id).toBe("from-file");
  });
});

describe("moveDiagram", () => {
  it("clears folderId when the destination folder does not exist", () => {
    const store = createTestDiagramStore();
    const folder = store.getState().addFolder("Team", null);
    const imported = store.getState().importDiagram(importable(folder.id));

    store.getState().moveDiagram(imported.id, "missing-folder");

    expect(store.getState().diagrams[imported.id]!.folderId).toBeUndefined();
  });

  it("moves into an existing folder", () => {
    const store = createTestDiagramStore();
    const folder = store.getState().addFolder("Team", null);
    const imported = store.getState().importDiagram(importable());

    store.getState().moveDiagram(imported.id, folder.id);

    expect(store.getState().diagrams[imported.id]!.folderId).toBe(folder.id);
  });
});

describe("moveFolder", () => {
  it("re-parents a folder and can send it back to the root", () => {
    const store = createTestDiagramStore();
    const a = store.getState().addFolder("A", null);
    const b = store.getState().addFolder("B", null);

    store.getState().moveFolder(b.id, a.id);
    expect(store.getState().folders[b.id]!.parentId).toBe(a.id);

    store.getState().moveFolder(b.id, null);
    expect(store.getState().folders[b.id]!.parentId).toBeNull();
  });

  it("refuses a folder into itself or into any descendant", () => {
    const store = createTestDiagramStore();
    const a = store.getState().addFolder("A", null);
    const b = store.getState().addFolder("B", a.id);
    const c = store.getState().addFolder("C", b.id);

    store.getState().moveFolder(a.id, a.id);
    store.getState().moveFolder(a.id, b.id);
    store.getState().moveFolder(a.id, c.id);

    expect(store.getState().folders[a.id]!.parentId).toBeNull();
    expect(store.getState().folders[b.id]!.parentId).toBe(a.id);
    expect(store.getState().folders[c.id]!.parentId).toBe(b.id);
  });

  it("ignores a missing folder or destination", () => {
    const store = createTestDiagramStore();
    const a = store.getState().addFolder("A", null);

    store.getState().moveFolder(a.id, "missing");
    store.getState().moveFolder("missing", a.id);

    expect(store.getState().folders[a.id]!.parentId).toBeNull();
    expect(store.getState().folders["missing"]).toBeUndefined();
  });
});

describe("setTextsVisible", () => {
  it("turns the text layer on and writes nothing when it is off", () => {
    const store = createTestDiagramStore();
    const diagram = store.getState().addDiagram("Plan", "context");

    expect(store.getState().diagrams[diagram.id]!.textsVisible).toBeUndefined();

    store.getState().setTextsVisible(diagram.id, true);
    expect(store.getState().diagrams[diagram.id]!.textsVisible).toBe(true);

    store.getState().setTextsVisible(diagram.id, false);
    expect("textsVisible" in store.getState().diagrams[diagram.id]!).toBe(false);
  });

  it("is a no-op when the state does not change", () => {
    const store = createTestDiagramStore();
    const diagram = store.getState().addDiagram("Plan", "context");
    const before = store.getState().diagrams[diagram.id]!.updatedAt;

    store.getState().setTextsVisible(diagram.id, false);

    expect(store.getState().diagrams[diagram.id]!.updatedAt).toBe(before);
  });
});

describe("setShowLegend", () => {
  it("has three states: absent is automatic, false and true are written", () => {
    const store = createTestDiagramStore();
    const { id } = store.getState().addDiagram("Plan", "context");
    const read = () => store.getState().diagrams[id]!;

    expect("showLegend" in read()).toBe(false);
    store.getState().setShowLegend(id, false);
    expect(read().showLegend).toBe(false);
    store.getState().setShowLegend(id, true);
    expect(read().showLegend).toBe(true);
    store.getState().setShowLegend(id, undefined);
    expect("showLegend" in read()).toBe(false);
  });
});

describe("setLegendOverride", () => {
  it("renames, hides, and drops an override left empty", () => {
    const store = createTestDiagramStore();
    const { id } = store.getState().addDiagram("Plan", "context");
    const read = () => store.getState().diagrams[id]!;

    store.getState().setLegendOverride(id, "sig", { label: "  Domain events " });
    expect(read().legendOverrides).toEqual({ sig: { label: "Domain events" } });
    store.getState().setLegendOverride(id, "sig", { hidden: true });
    expect(read().legendOverrides).toEqual({ sig: { label: "Domain events", hidden: true } });
    store.getState().setLegendOverride(id, "sig", { label: "" });
    expect(read().legendOverrides).toEqual({ sig: { hidden: true } });
    store.getState().setLegendOverride(id, "sig", { hidden: false });
    expect("legendOverrides" in read()).toBe(false);
  });

  it("is a no-op when nothing changes", () => {
    const store = createTestDiagramStore();
    const { id } = store.getState().addDiagram("Plan", "context");
    const before = store.getState().diagrams[id]!.updatedAt;
    store.getState().setLegendOverride(id, "sig", { label: " ", hidden: false });
    expect(store.getState().diagrams[id]!.updatedAt).toBe(before);
  });
});
