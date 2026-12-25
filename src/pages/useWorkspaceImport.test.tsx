import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDiagramStore } from "@/features/diagram";
import { MAX_WORKSPACE_IMPORT_CHARS } from "@/infrastructure/persistence/import-limits";

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import { useWorkspaceImport } from "./useWorkspaceImport";

function wrapper({ children }: { children: ReactNode }) {
  return <MemoryRouter>{children}</MemoryRouter>;
}

function diagramJson(name = "Shop", extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    id: "from-file",
    name,
    level: "context",
    createdAt: 1,
    updatedAt: 2,
    folderId: "folder-of-another-workspace",
    snapshot: { components: {}, connections: {}, flows: {}, iconLibrary: {} },
    nodeLayouts: {},
    edgeLayouts: {},
    viewport: { x: 0, y: 0, zoom: 1 },
    ...extra,
  });
}

const diagrams = () => Object.values(useDiagramStore.getState().diagrams);
const importedNames = () => diagrams().map((d) => d.name);

beforeEach(() => {
  vi.clearAllMocks();
  useDiagramStore.setState({ diagrams: {}, folders: {}, services: {}, activeDiagramId: null });
});

describe("importJsonText", () => {
  it("imports a valid diagram under a fresh id, renamed, with the foreign folder id dropped", () => {
    const { result } = renderHook(() => useWorkspaceImport(), { wrapper });
    let ok = false;
    act(() => {
      ok = result.current.importJsonText(diagramJson());
    });
    expect(ok).toBe(true);
    const [imported] = diagrams();
    expect(diagrams()).toHaveLength(1);
    expect(imported.id).not.toBe("from-file");
    expect(imported.name).toMatch(/^Shop - imported /);
    expect(imported.folderId).toBeUndefined();
    // a single import opens the diagram it created
    expect(useDiagramStore.getState().activeDiagramId).toBe(imported.id);
  });

  it("files the diagram in the target folder when it exists", () => {
    const folder = useDiagramStore.getState().addFolder("Team", null);
    const { result } = renderHook(() => useWorkspaceImport({ targetFolderId: folder.id }), {
      wrapper,
    });
    act(() => {
      result.current.importJsonText(diagramJson());
    });
    expect(diagrams()[0].folderId).toBe(folder.id);
  });

  it("falls back to the root when the target folder no longer exists", () => {
    const { result } = renderHook(() => useWorkspaceImport({ targetFolderId: "deleted" }), {
      wrapper,
    });
    act(() => {
      result.current.importJsonText(diagramJson());
    });
    expect(diagrams()).toHaveLength(1);
    expect(diagrams()[0].folderId).toBeUndefined();
  });

  it("rejects malformed JSON, with the parser's reason, and imports nothing", () => {
    const { result } = renderHook(() => useWorkspaceImport(), { wrapper });
    let ok = true;
    act(() => {
      ok = result.current.importJsonText("{not json");
    });
    expect(ok).toBe(false);
    expect(diagrams()).toHaveLength(0);
    expect(toast.error).toHaveBeenCalledOnce();
    expect(toast.error.mock.calls[0][0]).toBeTruthy();
  });

  it("rejects JSON that is not a diagram", () => {
    const { result } = renderHook(() => useWorkspaceImport(), { wrapper });
    let ok = true;
    act(() => {
      ok = result.current.importJsonText(JSON.stringify({ hello: "world" }));
    });
    expect(ok).toBe(false);
    expect(diagrams()).toHaveLength(0);
    expect(toast.error).toHaveBeenCalledOnce();
  });

  it("refuses text over the size limit before parsing it", () => {
    const parse = vi.spyOn(JSON, "parse");
    const { result } = renderHook(() => useWorkspaceImport(), { wrapper });
    let ok = true;
    act(() => {
      ok = result.current.importJsonText("x".repeat(MAX_WORKSPACE_IMPORT_CHARS + 1));
    });
    expect(ok).toBe(false);
    expect(parse).not.toHaveBeenCalled();
    parse.mockRestore();
  });
});

describe("importJsonSources", () => {
  it("skips the manifest and non-JSON files, and reports the count it imported", () => {
    const { result } = renderHook(() => useWorkspaceImport(), { wrapper });
    let outcome = { imported: 0, failed: 0, pendingRelink: 0 };
    act(() => {
      outcome = result.current.importJsonSources([
        { name: "a.json", text: diagramJson("A") },
        { name: "b.json", text: diagramJson("B") },
        { name: "structura-manifest.json", text: "{}" },
        { name: "notes.txt", text: "hello" },
        { name: ".hidden.json", text: diagramJson("H") },
      ]);
    });
    expect(outcome).toEqual({ imported: 2, failed: 0, pendingRelink: 0 });
    expect(importedNames().sort()).toEqual([
      expect.stringContaining("A - imported"),
      expect.stringContaining("B - imported"),
    ]);
    expect(toast.success).toHaveBeenCalledOnce();
    // several files at once never navigate to one of them
    expect(useDiagramStore.getState().activeDiagramId).toBeNull();
  });

  it("counts failures per file without stopping the batch", () => {
    const { result } = renderHook(() => useWorkspaceImport(), { wrapper });
    let outcome = { imported: 0, failed: 0, pendingRelink: 0 };
    act(() => {
      outcome = result.current.importJsonSources([
        { name: "good.json", text: diagramJson("Good") },
        { name: "bad.json", text: "{{" },
        { name: "empty.json", text: JSON.stringify({}) },
        { name: "huge.json", text: "x".repeat(MAX_WORKSPACE_IMPORT_CHARS + 1) },
      ]);
    });
    expect(outcome).toEqual({ imported: 1, failed: 3, pendingRelink: 0 });
    expect(diagrams()).toHaveLength(1);
    expect(toast.error).toHaveBeenCalledTimes(3);
  });

  it("recreates the folder tree of a picked directory under the target and reuses it", () => {
    const { result } = renderHook(() => useWorkspaceImport(), { wrapper });
    act(() => {
      result.current.importJsonSources([
        { name: "one.json", text: diagramJson("One"), relativePath: "Acme/API/one.json" },
        { name: "two.json", text: diagramJson("Two"), relativePath: "Acme/API/two.json" },
        { name: "three.json", text: diagramJson("Three"), relativePath: "Acme/three.json" },
      ]);
    });
    const folders = Object.values(useDiagramStore.getState().folders);
    expect(folders.map((f) => f.name).sort()).toEqual(["API", "Acme"]);
    const acme = folders.find((f) => f.name === "Acme")!;
    const api = folders.find((f) => f.name === "API")!;
    expect(api.parentId).toBe(acme.id);
    const folderOf = (needle: string) =>
      diagrams().find((d) => d.name.startsWith(needle))?.folderId;
    expect(folderOf("One")).toBe(api.id);
    expect(folderOf("Two")).toBe(api.id);
    expect(folderOf("Three")).toBe(acme.id);
  });

  it("reports nothing to do for a batch with no importable files", () => {
    const { result } = renderHook(() => useWorkspaceImport(), { wrapper });
    let outcome = { imported: -1, failed: -1, pendingRelink: -1 };
    act(() => {
      outcome = result.current.importJsonSources([{ name: "readme.md", text: "x" }]);
    });
    expect(outcome).toEqual({ imported: 0, failed: 0, pendingRelink: 0 });
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("relink flow", () => {
  it("has no pending plan and ignores confirm and cancel when nothing waits", () => {
    const { result } = renderHook(() => useWorkspaceImport(), { wrapper });
    expect(result.current.pendingRelinkPlan).toBeNull();
    act(() => {
      result.current.confirmRelink({} as never);
      result.current.cancelRelink();
    });
    expect(diagrams()).toHaveLength(0);
    expect(toast.success).not.toHaveBeenCalled();
  });
});
