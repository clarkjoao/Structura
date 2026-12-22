import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Diagram } from "@/features/diagram";
import { useDiagramStore } from "@/features/diagram";
import { keepHistoryForUnchangedDiagrams } from "@/features/diagram/store/helpers/history-scope";
import { useWorkspaceFocusSync } from "./useWorkspaceFocusSync";

const mocks = vi.hoisted(() => ({
  readManifest: vi.fn(),
  loadWorkspace: vi.fn(),
  setFolders: vi.fn(),
  hasUnflushed: vi.fn(),
}));

vi.mock("@/infrastructure/persistence/FileSystemAdapter", () => ({
  fileSystemAdapter: {
    isConnected: true,
    readManifest: mocks.readManifest,
    loadWorkspace: mocks.loadWorkspace,
    setFolders: mocks.setFolders,
  },
}));
vi.mock("@/infrastructure/persistence/fileSystemBoot", () => ({
  hasUnflushedFolderChanges: mocks.hasUnflushed,
  hydrateIconStoreFromWorkspace: (workspace: { diagrams: Record<string, unknown> }) => workspace,
}));
// No sync has ever been recorded, so any manifest counts as newer.
vi.mock("@/infrastructure/persistence/kvStorage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/infrastructure/persistence/kvStorage")>()),
  kvGetItem: () => null,
}));
vi.mock("@/infrastructure/persistence/folderSyncTimestamp", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/infrastructure/persistence/folderSyncTimestamp")>()),
  recordFolderSyncSuccess: vi.fn(),
}));

const diagram = (id: string, updatedAt: number): Diagram =>
  ({ id, name: id, updatedAt }) as unknown as Diagram;

const entry = (diagramId: string) => ({ diagramId });

function workspaceOnDisk(diagrams: Diagram[]) {
  return {
    diagrams: Object.fromEntries(diagrams.map((d) => [d.id, d])),
    services: {},
    folders: {},
    activeDiagramId: diagrams[0]?.id ?? null,
  };
}

/** The tab is shown again. */
async function showTab() {
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  mocks.readManifest.mockResolvedValue({ updatedAt: new Date().toISOString() });
  mocks.hasUnflushed.mockReturnValue(false);
  mocks.loadWorkspace.mockResolvedValue(workspaceOnDisk([diagram("a", 2), diagram("b", 5)]));
  useDiagramStore.setState({
    diagrams: { a: diagram("a", 1), b: diagram("b", 5) },
    past: [entry("a"), entry("b")] as never,
    future: [entry("a")] as never,
    activeDiagramId: "a",
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("useWorkspaceFocusSync", () => {
  it("replaces the workspace from the folder when nothing is waiting to be written", async () => {
    renderHook(() => useWorkspaceFocusSync());
    await showTab();

    expect(mocks.loadWorkspace).toHaveBeenCalledTimes(1);
    expect(useDiagramStore.getState().diagrams.a.updatedAt).toBe(2);
  });

  it("keeps the undo history of a diagram that came back unchanged, drops the changed one's", async () => {
    renderHook(() => useWorkspaceFocusSync());
    await showTab();

    const { past, future } = useDiagramStore.getState();
    expect(past.map((e) => e.diagramId)).toEqual(["b"]);
    expect(future).toEqual([]);
  });

  it("does not pull while local edits have not reached the folder", async () => {
    mocks.hasUnflushed.mockReturnValue(true);
    renderHook(() => useWorkspaceFocusSync());
    await showTab();

    expect(mocks.loadWorkspace).not.toHaveBeenCalled();
    expect(useDiagramStore.getState().diagrams.a.updatedAt).toBe(1);
    expect(useDiagramStore.getState().past).toHaveLength(2);
  });

  it("drops the pull when an edit lands while the folder is being read", async () => {
    mocks.hasUnflushed.mockReturnValueOnce(false).mockReturnValue(true);
    renderHook(() => useWorkspaceFocusSync());
    await showTab();

    expect(mocks.loadWorkspace).toHaveBeenCalledTimes(1);
    expect(useDiagramStore.getState().diagrams.a.updatedAt).toBe(1);
    expect(useDiagramStore.getState().past).toHaveLength(2);
  });

  it("tries again the next time the tab is shown once the edit has been written", async () => {
    mocks.hasUnflushed.mockReturnValueOnce(true).mockReturnValue(false);
    renderHook(() => useWorkspaceFocusSync());
    await showTab();
    expect(mocks.loadWorkspace).not.toHaveBeenCalled();

    await showTab();
    expect(mocks.loadWorkspace).toHaveBeenCalledTimes(1);
  });
});

describe("keepHistoryForUnchangedDiagrams", () => {
  it("drops the entries of a diagram that was removed or changed on disk", () => {
    const kept = keepHistoryForUnchangedDiagrams(
      [entry("same"), entry("changed"), entry("gone")],
      { same: { updatedAt: 1 }, changed: { updatedAt: 1 }, gone: { updatedAt: 1 } },
      { same: { updatedAt: 1 }, changed: { updatedAt: 2 } },
    );
    expect(kept.map((e) => e.diagramId)).toEqual(["same"]);
  });
});

describe("keepHistoryForUnchangedDiagrams and the service registry", () => {
  it("drops an entry that carries registry entries even when its diagram is unchanged", () => {
    const stamped = { a: { updatedAt: 1 } };
    const kept = keepHistoryForUnchangedDiagrams(
      [{ diagramId: "a", services: { s1: null } }, { diagramId: "a" }],
      stamped,
      stamped,
    );
    expect(kept).toEqual([{ diagramId: "a" }]);
  });
});
