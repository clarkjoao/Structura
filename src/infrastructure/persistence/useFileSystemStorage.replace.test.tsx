import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const adapter = vi.hoisted(() => ({
  isConnected: false,
  needsPermission: false,
  hasPermissionError: false,
  folderName: "ws" as string | null,
  pendingFolderName: null as string | null,
  missingFolderName: null as string | null,
  tryReconnect: vi.fn(async () => false),
  connect: vi.fn(async () => true),
  loadWorkspace: vi.fn(async () => null),
  scanWorkspace: vi.fn(async (): Promise<unknown> => ({
    valid: [],
    totalFilesScanned: 0,
    manifest: null,
  })),
  setPermissionErrorCallback: vi.fn(),
  setFolderMissingCallback: vi.fn(),
  setFolders: vi.fn(),
  computePathSegments: vi.fn(() => [] as string[]),
  checkPermission: vi.fn(async () => true),
  ensureFolderExists: vi.fn(async () => true),
}));

vi.hoisted(() => {
  Object.defineProperty(globalThis, "showDirectoryPicker", { value: () => {}, configurable: true });
});

vi.mock("./FileSystemAdapter", () => ({ fileSystemAdapter: adapter }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));
vi.mock("./fileSystemBoot", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./fileSystemBoot")>()),
  flushWorkspaceToConnectedFolder: vi.fn(async () => true),
  flushWorkspaceToBrowserStorageNow: vi.fn(async () => true),
  startFileSystemSync: vi.fn(),
}));

import "@/features/elements/bootstrap";
import { useDiagramStore } from "@/features/diagram";
import type { Diagram } from "@/features/diagram";
import { useFileSystemStorage } from "./useFileSystemStorage";

function fromFolder(id: string, name: string, updatedAt: number, componentName?: string): Diagram {
  return {
    id,
    name,
    level: "context",
    createdAt: 1,
    updatedAt,
    snapshot: {
      components: componentName
        ? { c1: { id: "c1", name: componentName, type: "service" } as never }
        : {},
      connections: {},
      flows: {},
      iconLibrary: {},
    },
    nodeLayouts: {},
    edgeLayouts: {},
    viewport: { x: 0, y: 0, zoom: 1 },
  } as Diagram;
}

async function scanned(valid: Diagram[], manifest: unknown = null) {
  adapter.scanWorkspace.mockResolvedValue({ valid, totalFilesScanned: valid.length, manifest });
  const hook = renderHook(() => useFileSystemStorage());
  await act(async () => {
    await hook.result.current.connect();
  });
  return hook;
}

beforeEach(() => {
  vi.clearAllMocks();
  adapter.isConnected = false;
  useDiagramStore.setState({ diagrams: {}, past: [], future: [], activeDiagramId: null });
});

function localDiagramWithHistory() {
  const store = useDiagramStore.getState();
  const local = store.addDiagram("Local", "context");
  store.openDiagram(local.id);
  useDiagramStore.getState().addComponent("service" as never, "LocalComp", null);
  expect(useDiagramStore.getState().past.length).toBeGreaterThan(0);
  return local;
}

describe("replacing the workspace from the folder", () => {
  it("overwrite drops the old undo history, so undo cannot bring local content back", async () => {
    const local = localDiagramWithHistory();
    const hook = await scanned([fromFolder(local.id, "FromFolder", 5, "FolderComp")]);

    await act(async () => {
      await hook.result.current.confirmOverwrite();
    });
    act(() => useDiagramStore.getState().undo());

    const comps = Object.values(useDiagramStore.getState().diagrams[local.id]!.snapshot.components);
    expect(comps.map((c) => c.name)).toEqual(["FolderComp"]);
    expect(useDiagramStore.getState().past).toEqual([]);
  });

  it("overwrite without a manifest does not leave the open diagram pointing at a deleted one", async () => {
    const local = localDiagramWithHistory();
    const hook = await scanned([fromFolder("d-folder", "Folder", 5)]);

    await act(async () => {
      await hook.result.current.confirmOverwrite();
    });

    const state = useDiagramStore.getState();
    expect(state.diagrams[local.id]).toBeUndefined();
    expect(state.activeDiagramId).toBe("d-folder");
  });

  it("merge keeps the open diagram's history when the folder's copy is the same", async () => {
    const local = localDiagramWithHistory();
    const same = useDiagramStore.getState().diagrams[local.id]!;

    const hook = await scanned([{ ...same }, fromFolder("d-new", "New", 5)]);
    await act(async () => {
      await hook.result.current.confirmMerge();
    });

    expect(useDiagramStore.getState().past.some((e) => e.diagramId === local.id)).toBe(true);
  });

  it("merge drops the open diagram's history when the folder's copy differs", async () => {
    const local = localDiagramWithHistory();
    const updatedAt = useDiagramStore.getState().diagrams[local.id]!.updatedAt;

    const hook = await scanned([fromFolder(local.id, "Changed", updatedAt + 100, "FolderComp")]);
    await act(async () => {
      await hook.result.current.confirmMerge();
    });
    act(() => useDiagramStore.getState().undo());

    const comps = Object.values(useDiagramStore.getState().diagrams[local.id]!.snapshot.components);
    expect(comps.map((c) => c.name)).toEqual(["FolderComp"]);
  });
});
