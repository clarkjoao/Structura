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
  disconnect: vi.fn(async () => {}),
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

  it("overwrite without a manifest drops local folders and services and the references to them", async () => {
    const local = localDiagramWithHistory();
    useDiagramStore.setState({
      folders: { f1: { id: "f1", name: "F" } as never },
      services: { s1: { id: "s1", name: "S" } as never },
      userTemplates: { t1: { id: "t1", name: "T" } as never },
    });
    const incoming = fromFolder("d-folder", "Folder", 5, "Comp");
    (incoming as { folderId?: string }).folderId = "f1";
    (incoming.snapshot.components.c1 as { serviceId?: string }).serviceId = "s1";
    const hook = await scanned([incoming]);

    await act(async () => {
      await hook.result.current.confirmOverwrite();
    });

    const state = useDiagramStore.getState();
    expect(state.diagrams[local.id]).toBeUndefined();
    expect(state.folders).toEqual({});
    expect(state.services).toEqual({});
    expect(state.diagrams["d-folder"]!.folderId).toBeNull();
    expect(
      (state.diagrams["d-folder"]!.snapshot.components.c1 as { serviceId?: string }).serviceId,
    ).toBeUndefined();
    // Not part of the folder format, so overwrite leaves them.
    expect(Object.keys(state.userTemplates)).toEqual(["t1"]);
  });

  it("overwrite with a manifest keeps the references the manifest defines", async () => {
    const incoming = fromFolder("d-folder", "Folder", 5, "Comp");
    (incoming as { folderId?: string }).folderId = "f9";
    const hook = await scanned([incoming], {
      folders: { f9: { id: "f9", name: "F9" } },
      services: {},
      activeDiagramId: "d-folder",
    });

    await act(async () => {
      await hook.result.current.confirmOverwrite();
    });

    expect(useDiagramStore.getState().diagrams["d-folder"]!.folderId).toBe("f9");
  });

  it("discarding the workspace on disconnect also clears userTemplates", async () => {
    adapter.isConnected = true;
    useDiagramStore.setState({ userTemplates: { t1: { id: "t1", name: "T" } as never } });
    const hook = renderHook(() => useFileSystemStorage());
    await act(async () => {
      await hook.result.current.confirmDisconnectWithoutBackup();
    });
    expect(useDiagramStore.getState().userTemplates).toEqual({});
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
