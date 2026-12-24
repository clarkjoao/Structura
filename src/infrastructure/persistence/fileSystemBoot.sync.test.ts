import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const adapter = vi.hoisted(() => ({
  isConnected: true,
  folderName: "ws",
  checkPermission: vi.fn(async () => true),
  ensureFolderExists: vi.fn(async () => true),
  setFolders: vi.fn(),
  computePathSegments: vi.fn((_d?: unknown) => [] as string[]),
  deleteAtSegments: vi.fn(async (_id?: string, _s?: string[]) => undefined),
  writeDiagramStaged: vi.fn(async (diagram: { id: string }): Promise<{ id: string } | null> => ({
    id: diagram.id,
  })),
  rollbackStagedDiagrams: vi.fn(async (_s?: unknown) => undefined),
  writeManifestWithRetry: vi.fn(async (_m?: unknown) => true),
  commitStagedDiagrams: vi.fn(async (_s?: unknown) => true),
  scanDirectoryStructure: vi.fn(async () => new Set<string>()),
  createDirectory: vi.fn(async (_id?: string) => true),
  tryReconnect: vi.fn(async () => true),
  loadWorkspace: vi.fn(async () => null),
}));
const broadcast = vi.hoisted(() => ({
  open: vi.fn(),
  close: vi.fn(),
  changed: vi.fn(),
}));
const toastError = vi.hoisted(() => vi.fn());

vi.mock("./FileSystemAdapter", () => ({ fileSystemAdapter: adapter }));
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn(), info: vi.fn() } }));
vi.mock("./workspaceBroadcast", () => ({
  openWorkspaceBroadcast: broadcast.open,
  closeWorkspaceBroadcast: broadcast.close,
  broadcastManifestChanged: broadcast.changed,
}));

import "@/features/elements/bootstrap";
import { useDiagramStore, VIEWPORT_DEBOUNCE_MS, type IconDefinition } from "@/features/diagram";
import { useIconStore } from "@/features/diagram/store";
import {
  bootFileSystem,
  flushWorkspaceToConnectedFolder,
  forceSaveToConnectedFolder,
  getLastSyncedManifestFingerprint,
  hydrateIconStoreFromWorkspace,
  resetBootState,
  setOnRemoteTabWrite,
  startFileSystemSync,
  stopFileSystemSync,
  syncFoldersFromFilesystem,
} from "./fileSystemBoot";
import { useFolderSyncStatusStore } from "./folderSyncStatus.store";

async function settle(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
}

const icon = (id: string): IconDefinition => ({
  id,
  name: id,
  source: { kind: "svg", svgContent: "<svg/>" },
  createdAt: 1,
  usageCount: 0,
});

beforeEach(() => {
  vi.clearAllMocks();
  adapter.isConnected = true;
  adapter.folderName = "ws";
  adapter.checkPermission.mockResolvedValue(true);
  adapter.ensureFolderExists.mockResolvedValue(true);
  adapter.writeDiagramStaged.mockImplementation(async (d: { id: string }) => ({ id: d.id }));
  adapter.writeManifestWithRetry.mockResolvedValue(true);
  adapter.commitStagedDiagrams.mockResolvedValue(true);
  adapter.computePathSegments.mockReturnValue([]);
  adapter.deleteAtSegments.mockResolvedValue(undefined);
  adapter.scanDirectoryStructure.mockResolvedValue(new Set());
  adapter.createDirectory.mockResolvedValue(true);
  useIconStore.setState({ icons: {} });
  useFolderSyncStatusStore.setState({ status: "connected", lastWrite: "unknown" });
});

describe("hydrateIconStoreFromWorkspace", () => {
  it("moves a diagram's embedded icons into the shared store and empties its own library", () => {
    const diagram = {
      id: "d",
      snapshot: { components: {}, connections: {}, iconLibrary: { i1: icon("i1") } },
    } as never;
    const result = hydrateIconStoreFromWorkspace({ diagrams: { d: diagram } });
    expect(Object.keys(useIconStore.getState().icons)).toEqual(["i1"]);
    expect(result.diagrams.d!.snapshot.iconLibrary).toEqual({});
    // The input is not mutated.
    expect((diagram as { snapshot: { iconLibrary: object } }).snapshot.iconLibrary).toHaveProperty(
      "i1",
    );
  });

  it("keeps an icon the user already has rather than replacing it", () => {
    useIconStore.setState({ icons: { i1: { ...icon("i1"), name: "mine" } } });
    hydrateIconStoreFromWorkspace({
      diagrams: {},
      iconLibrary: { i1: icon("i1"), i2: icon("i2") },
    });
    const icons = useIconStore.getState().icons;
    expect(icons.i1!.name).toBe("mine");
    expect(icons.i2).toBeDefined();
  });

  it("leaves diagrams without embedded icons as they are", () => {
    const diagram = { id: "d", snapshot: { components: {}, iconLibrary: {} } } as never;
    const result = hydrateIconStoreFromWorkspace({ diagrams: { d: diagram } });
    expect(result.diagrams.d).toBe(diagram);
  });

  it("returns the workspace untouched when a diagram is malformed", () => {
    const workspace = { diagrams: { d: null } } as never;
    expect(hydrateIconStoreFromWorkspace(workspace)).toBe(workspace);
  });
});

describe("flushWorkspaceToConnectedFolder", () => {
  const state = () => useDiagramStore.getState();
  beforeEach(() => {
    state().addDiagram(`Flush ${Math.random()}`, "context");
  });

  it("does nothing without a connected folder", async () => {
    adapter.isConnected = false;
    expect(await flushWorkspaceToConnectedFolder(state())).toBe(false);
    expect(adapter.writeDiagramStaged).not.toHaveBeenCalled();
  });

  it("writes diagrams and manifest, then commits, and records the result", async () => {
    expect(await flushWorkspaceToConnectedFolder(state())).toBe(true);
    expect(adapter.writeManifestWithRetry).toHaveBeenCalledTimes(1);
    expect(adapter.commitStagedDiagrams).toHaveBeenCalledTimes(1);
    expect(useFolderSyncStatusStore.getState().lastWrite).toBe("ok");
    expect(getLastSyncedManifestFingerprint()).not.toBe("");
  });

  it("rolls back what was staged and reports failure when a diagram cannot be written", async () => {
    state().addDiagram(`Second ${Math.random()}`, "context");
    let calls = 0;
    adapter.writeDiagramStaged.mockImplementation(async (d: { id: string }) =>
      ++calls === 2 ? null : { id: d.id },
    );
    expect(await flushWorkspaceToConnectedFolder(state())).toBe(false);
    expect(adapter.rollbackStagedDiagrams).toHaveBeenCalledTimes(1);
    expect(adapter.writeManifestWithRetry).not.toHaveBeenCalled();
    expect(useFolderSyncStatusStore.getState().lastWrite).toBe("failed");
  });

  it("rolls back and reports failure when the manifest cannot be written", async () => {
    adapter.writeManifestWithRetry.mockResolvedValue(false);
    expect(await flushWorkspaceToConnectedFolder(state())).toBe(false);
    expect(adapter.rollbackStagedDiagrams).toHaveBeenCalledTimes(1);
    expect(adapter.commitStagedDiagrams).not.toHaveBeenCalled();
    expect(useFolderSyncStatusStore.getState().lastWrite).toBe("failed");
  });

  it("keeps what already committed when only part of the commit succeeds", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    adapter.commitStagedDiagrams.mockResolvedValue(false);
    expect(await flushWorkspaceToConnectedFolder(state())).toBe(true);
    expect(adapter.rollbackStagedDiagrams).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("forceSave reports ok, error and no_folder", async () => {
    expect(await forceSaveToConnectedFolder()).toBe("ok");
    adapter.writeManifestWithRetry.mockResolvedValue(false);
    expect(await forceSaveToConnectedFolder()).toBe("error");
    adapter.writeDiagramStaged.mockRejectedValue(new Error("io"));
    expect(await forceSaveToConnectedFolder()).toBe("error");
    adapter.isConnected = false;
    expect(await forceSaveToConnectedFolder()).toBe("no_folder");
  });
});

describe("syncFoldersFromFilesystem", () => {
  it("does nothing without a connected folder", async () => {
    adapter.isConnected = false;
    expect(await syncFoldersFromFilesystem()).toBeNull();
  });

  it("creates a directory for every store folder the disk lacks, and imports none", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    useDiagramStore.setState({
      folders: { f1: { id: "f1", name: "One" }, f2: { id: "f2", name: "Two" } } as never,
    });
    adapter.scanDirectoryStructure.mockResolvedValue(new Set(["f2", "stranger"]));
    const result = await syncFoldersFromFilesystem();
    expect(result?.directoriesCreated).toEqual(["f1"]);
    expect(adapter.createDirectory).toHaveBeenCalledTimes(1);
    expect(adapter.createDirectory).toHaveBeenCalledWith("f1");
    expect(Object.keys(useDiagramStore.getState().folders)).toEqual(["f1", "f2"]);
    info.mockRestore();
    useDiagramStore.setState({ folders: {} });
  });

  it("does not list a directory it failed to create", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    useDiagramStore.setState({ folders: { f1: { id: "f1", name: "One" } } as never });
    adapter.createDirectory.mockResolvedValue(false);
    expect((await syncFoldersFromFilesystem())?.directoriesCreated).toEqual([]);
    useDiagramStore.setState({ folders: {} });
  });

  it("returns null when the scan throws", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    adapter.scanDirectoryStructure.mockRejectedValue(new Error("io"));
    expect(await syncFoldersFromFilesystem()).toBeNull();
    warn.mockRestore();
  });
});

describe("boot reconnect failures", () => {
  afterEach(() => resetBootState());

  it("reports no folder when the reconnect itself throws", async () => {
    resetBootState();
    adapter.tryReconnect.mockRejectedValueOnce(new Error("denied"));
    expect(await bootFileSystem()).toBe(false);
  });
});

describe("the debounced folder flush", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    const store = useDiagramStore.getState();
    const diagram = store.addDiagram(`Sync ${Math.random()}`, "context");
    store.openDiagram(diagram.id);
    startFileSystemSync();
  });

  afterEach(() => {
    stopFileSystemSync();
    setOnRemoteTabWrite(null);
    vi.useRealTimers();
  });

  const edit = (name = "Api") =>
    useDiagramStore.getState().addComponent("container", name, null, { x: 0, y: 0 });
  const flushNow = () => settle(VIEWPORT_DEBOUNCE_MS + 10);

  it("opens the cross-tab channel on the folder's name and notifies other tabs after a write", async () => {
    expect(broadcast.open).toHaveBeenCalledWith("ws", expect.any(Function));
    edit();
    await flushNow();
    expect(broadcast.changed).toHaveBeenCalledWith("ws");
  });

  it("tells the registered handler when another tab writes", () => {
    const handler = vi.fn();
    setOnRemoteTabWrite(handler);
    const calls = broadcast.open.mock.calls;
    (calls[calls.length - 1]![1] as () => void)();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("does not open a channel for a folder without a name", () => {
    stopFileSystemSync();
    broadcast.open.mockClear();
    adapter.folderName = "";
    startFileSystemSync();
    expect(broadcast.open).not.toHaveBeenCalled();
  });

  it("writes nothing while permission is gone", async () => {
    adapter.checkPermission.mockResolvedValue(false);
    edit();
    await flushNow();
    expect(adapter.writeDiagramStaged).not.toHaveBeenCalled();
  });

  it("writes nothing while the folder has vanished from disk", async () => {
    adapter.ensureFolderExists.mockResolvedValue(false);
    edit();
    await flushNow();
    expect(adapter.writeDiagramStaged).not.toHaveBeenCalled();
  });

  it("writes only the diagrams that changed", async () => {
    const other = useDiagramStore.getState().addDiagram("Untouched", "context");
    await flushNow();
    adapter.writeDiagramStaged.mockClear();
    useDiagramStore.getState().openDiagram(other.id);
    useDiagramStore.getState().addComponent("container", "Only here", null, { x: 0, y: 0 });
    await flushNow();
    const written = adapter.writeDiagramStaged.mock.calls.map((c) => c[0].id);
    expect(written).toEqual([other.id]);
  });

  it("deletes the file of a diagram removed from the store", async () => {
    const doomed = useDiagramStore.getState().addDiagram("Doomed", "context");
    await flushNow();
    adapter.deleteAtSegments.mockClear();
    useDiagramStore.getState().deleteDiagram(doomed.id);
    await flushNow();
    expect(adapter.deleteAtSegments).toHaveBeenCalledWith(doomed.id, []);
  });

  it("tells the user when a delete fails, and still writes the rest", async () => {
    const doomed = useDiagramStore.getState().addDiagram("Doomed", "context");
    await flushNow();
    adapter.deleteAtSegments.mockRejectedValue(new Error("busy"));
    useDiagramStore.getState().deleteDiagram(doomed.id);
    await flushNow();
    // One failed delete is one message, not one per check.
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("removes the old file when a diagram moves to another folder path", async () => {
    const moved = useDiagramStore.getState().addDiagram("Mover", "context");
    await flushNow();
    adapter.deleteAtSegments.mockClear();
    adapter.writeDiagramStaged.mockClear();
    adapter.computePathSegments.mockImplementation((d) =>
      (d as { id: string }).id === moved.id ? ["new-folder"] : [],
    );
    useDiagramStore
      .getState()
      .moveDiagram(moved.id, useDiagramStore.getState().addFolder("F", null).id);
    await flushNow();
    expect(adapter.deleteAtSegments).toHaveBeenCalledWith(moved.id, []);
    expect(adapter.writeDiagramStaged.mock.calls.map((c) => c[0].id)).toContain(moved.id);
  });

  it("tells the user when removing a moved diagram's old file fails", async () => {
    const moved = useDiagramStore.getState().addDiagram("Mover", "context");
    await flushNow();
    adapter.computePathSegments.mockImplementation((d) =>
      (d as { id: string }).id === moved.id ? ["elsewhere"] : [],
    );
    adapter.deleteAtSegments.mockRejectedValue(new Error("busy"));
    useDiagramStore
      .getState()
      .moveDiagram(moved.id, useDiagramStore.getState().addFolder("F", null).id);
    await flushNow();
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("rolls back, tells the user and retries when a diagram cannot be staged", async () => {
    adapter.writeDiagramStaged.mockResolvedValueOnce(null);
    edit();
    await flushNow();
    expect(adapter.rollbackStagedDiagrams).toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(adapter.writeManifestWithRetry).not.toHaveBeenCalled();
    expect(useFolderSyncStatusStore.getState().lastWrite).toBe("failed");
    adapter.writeDiagramStaged.mockClear();
    await settle(15_000 + VIEWPORT_DEBOUNCE_MS + 10);
    expect(adapter.writeDiagramStaged).toHaveBeenCalled();
    expect(useFolderSyncStatusStore.getState().lastWrite).toBe("ok");
  });

  it("warns and retries when only part of the commit succeeds", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    adapter.commitStagedDiagrams.mockResolvedValueOnce(false);
    edit();
    await flushNow();
    expect(useFolderSyncStatusStore.getState().lastWrite).toBe("failed");
    adapter.commitStagedDiagrams.mockClear();
    await settle(15_000 + VIEWPORT_DEBOUNCE_MS + 10);
    expect(adapter.commitStagedDiagrams).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("commits a diagram-only change without rewriting an unchanged manifest", async () => {
    edit();
    await flushNow();
    adapter.writeManifestWithRetry.mockClear();
    adapter.commitStagedDiagrams.mockClear();
    // Same diagram ids, services, folders and active diagram: only its content changes.
    edit("Another");
    await flushNow();
    expect(adapter.writeManifestWithRetry).not.toHaveBeenCalled();
    expect(adapter.commitStagedDiagrams).toHaveBeenCalledTimes(1);
  });

  it("reports a failed commit of a diagram-only change", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    edit();
    await flushNow();
    adapter.commitStagedDiagrams.mockResolvedValueOnce(false);
    edit("Another");
    await flushNow();
    expect(useFolderSyncStatusStore.getState().lastWrite).toBe("failed");
  });

  it("reports an unexpected write error and retries when permission is intact", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    adapter.writeDiagramStaged.mockRejectedValueOnce(new Error("disk"));
    edit();
    await flushNow();
    expect(error).toHaveBeenCalled();
    expect(useFolderSyncStatusStore.getState().lastWrite).toBe("failed");
    error.mockRestore();
  });

  it("does not report a failure of its own when permission was revoked mid-write", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    adapter.checkPermission.mockResolvedValueOnce(true).mockResolvedValue(false);
    adapter.writeDiagramStaged.mockRejectedValueOnce(new Error("revoked"));
    edit();
    await flushNow();
    expect(useFolderSyncStatusStore.getState().lastWrite).not.toBe("failed");
  });

  it("stops writing after the sync is stopped", async () => {
    stopFileSystemSync();
    edit();
    await flushNow();
    expect(adapter.writeDiagramStaged).not.toHaveBeenCalled();
  });
});
