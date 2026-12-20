import { describe, expect, it, vi } from "vitest";
import { TRASH_MAX_ENTRIES, TRASH_RETENTION_MS } from "../helpers/trash";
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

describe("addDiagram direction", () => {
  it("starts a diagram top to bottom when asked", () => {
    const store = createTestDiagramStore();
    const diagram = store.getState().addDiagram("Plan", "context", undefined, null, undefined, {
      direction: "TB",
    });
    expect(store.getState().diagrams[diagram.id]!.direction).toBe("TB");
  });

  it("stores left to right as no direction, whether it is asked for or not", () => {
    const store = createTestDiagramStore();
    const asked = store.getState().addDiagram("A", "context", undefined, null, undefined, {
      direction: "LR",
    });
    const plain = store.getState().addDiagram("B", "context");
    expect("direction" in store.getState().diagrams[asked.id]!).toBe(false);
    expect("direction" in store.getState().diagrams[plain.id]!).toBe(false);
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

describe("diagram trash", () => {
  it("deleteDiagram moves the diagram to the trash and restoreDiagram brings it back intact", () => {
    const store = createTestDiagramStore();
    const created = store.getState().addDiagram("Keep me", "context");

    store.getState().deleteDiagram(created.id);

    expect(store.getState().diagrams[created.id]).toBeUndefined();
    expect(store.getState().trash[created.id]!.diagram.name).toBe("Keep me");

    expect(store.getState().restoreDiagram(created.id)).toBe(true);
    expect(store.getState().diagrams[created.id]!.name).toBe("Keep me");
    expect(store.getState().trash[created.id]).toBeUndefined();
  });

  it("permanent delete skips the trash", () => {
    const store = createTestDiagramStore();
    const created = store.getState().addDiagram("Gone", "context");

    store.getState().deleteDiagram(created.id, { permanent: true });

    expect(store.getState().trash).toEqual({});
  });

  it("restores to the root when its folder was deleted meanwhile", () => {
    const store = createTestDiagramStore();
    const folder = store.getState().addFolder("Temp", null);
    const created = store.getState().addDiagram("In folder", "context", undefined, folder.id);
    store.getState().deleteDiagram(created.id);
    store.getState().deleteFolder(folder.id);

    store.getState().restoreDiagram(created.id);

    expect(store.getState().diagrams[created.id]!.folderId).toBeUndefined();
  });

  it("restoring an id that is not in the trash does nothing", () => {
    const store = createTestDiagramStore();
    expect(store.getState().restoreDiagram("nope")).toBe(false);
  });

  it("purgeTrashedDiagram and emptyTrash remove entries for good", () => {
    const store = createTestDiagramStore();
    const a = store.getState().addDiagram("A", "context");
    const b = store.getState().addDiagram("B", "context");
    store.getState().deleteDiagram(a.id);
    store.getState().deleteDiagram(b.id);

    store.getState().purgeTrashedDiagram(a.id);
    expect(Object.keys(store.getState().trash)).toEqual([b.id]);

    store.getState().emptyTrash();
    expect(store.getState().trash).toEqual({});
  });

  it("drops entries older than the retention window on the next delete", () => {
    vi.useFakeTimers();
    try {
      const store = createTestDiagramStore();
      const old = store.getState().addDiagram("Old", "context");
      store.getState().deleteDiagram(old.id);
      vi.setSystemTime(Date.now() + TRASH_RETENTION_MS + 1000);
      const fresh = store.getState().addDiagram("Fresh", "context");
      store.getState().deleteDiagram(fresh.id);

      expect(Object.keys(store.getState().trash)).toEqual([fresh.id]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps at most TRASH_MAX_ENTRIES, oldest first out", () => {
    vi.useFakeTimers();
    try {
      const store = createTestDiagramStore();
      const ids: string[] = [];
      for (let i = 0; i < TRASH_MAX_ENTRIES + 3; i++) {
        const d = store.getState().addDiagram(`D${i}`, "context");
        ids.push(d.id);
        vi.setSystemTime(Date.now() + 10);
        store.getState().deleteDiagram(d.id);
      }
      const kept = Object.keys(store.getState().trash);
      expect(kept).toHaveLength(TRASH_MAX_ENTRIES);
      expect(kept).not.toContain(ids[0]);
      expect(kept).toContain(ids[ids.length - 1]);
    } finally {
      vi.useRealTimers();
    }
  });
});
