import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const adapter = vi.hoisted(() => ({
  isConnected: false,
  needsPermission: false,
  hasPermissionError: false,
  folderName: "ws" as string | null,
  pendingFolderName: null as string | null,
  missingFolderName: null as string | null,
  connect: vi.fn(async () => true),
  disconnect: vi.fn(async () => {}),
  loadWorkspace: vi.fn(async (): Promise<Record<string, unknown> | null> => null),
  scanWorkspace: vi.fn(async (): Promise<Record<string, unknown>> => ({
    valid: [],
    totalFilesScanned: 0,
    manifest: null,
  })),
  requestReconnectPermission: vi.fn(async () => true),
  writeDiagram: vi.fn(async () => {}),
  writeManifest: vi.fn(async () => {}),
  setPermissionErrorCallback: vi.fn(),
  setFolderMissingCallback: vi.fn(),
  setFolders: vi.fn(),
}));

const boot = vi.hoisted(() => ({
  bootFileSystem: vi.fn(async () => true),
  flushWorkspaceToConnectedFolder: vi.fn(async () => true),
  hydrateIconStoreFromWorkspace: vi.fn((w: { diagrams: unknown }) => ({ diagrams: w.diagrams })),
  awaitBootScan: vi.fn(async (): Promise<unknown> => null),
  resetBootState: vi.fn(),
  startFileSystemSync: vi.fn(),
  setOnRemoteTabWrite: vi.fn(),
  getLastSyncedManifestFingerprint: vi.fn((): string | null => null),
  syncFoldersFromFilesystem: vi.fn(async () => {}),
}));

const flush = vi.hoisted(() => ({ browser: vi.fn(async (_o?: unknown) => true) }));

vi.hoisted(() => {
  Object.defineProperty(globalThis, "showDirectoryPicker", { value: () => {}, configurable: true });
});

const toastError = vi.hoisted(() => vi.fn());

vi.mock("./FileSystemAdapter", () => ({ fileSystemAdapter: adapter }));
vi.mock("./fileSystemBoot", () => boot);
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn(), info: vi.fn() } }));
vi.mock("@/features/diagram", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/diagram")>()),
  flushWorkspaceToBrowserStorageNow: flush.browser,
}));

import "@/features/elements/bootstrap";
import { useDiagramStore, PERSIST_KEY } from "@/features/diagram";
import { useElementPresetStore } from "@/features/element-presets";
import { defaultStorage } from "./LocalStorageAdapter";
import { workspaceStorage } from "./workspaceStorage";
import { useFolderSyncStatusStore } from "./folderSyncStatus.store";
import { useFileSystemStorage } from "./useFileSystemStorage";

const diagram = (id: string) => ({ id, name: id, nodes: [], edges: [] }) as never;
const status = () => useFolderSyncStatusStore.getState().status;

function mount() {
  return renderHook(() => useFileSystemStorage());
}

/** Mount with a connected adapter so the mount effect does not run a boot, then settle. */
async function mountConnected() {
  adapter.isConnected = true;
  const hook = mount();
  await act(async () => {
    await Promise.resolve();
  });
  return hook;
}

beforeEach(() => {
  vi.clearAllMocks();
  adapter.isConnected = false;
  adapter.needsPermission = false;
  adapter.hasPermissionError = false;
  adapter.folderName = "ws";
  adapter.pendingFolderName = null;
  adapter.missingFolderName = null;
  adapter.connect.mockResolvedValue(true);
  adapter.loadWorkspace.mockResolvedValue(null);
  adapter.scanWorkspace.mockResolvedValue({ valid: [], totalFilesScanned: 0, manifest: null });
  adapter.requestReconnectPermission.mockResolvedValue(true);
  boot.bootFileSystem.mockResolvedValue(true);
  boot.flushWorkspaceToConnectedFolder.mockResolvedValue(true);
  boot.awaitBootScan.mockResolvedValue(null);
  boot.getLastSyncedManifestFingerprint.mockReturnValue(null);
  flush.browser.mockResolvedValue(true);
  useFolderSyncStatusStore.setState({ status: "disconnected", folderName: null });
  useDiagramStore.setState({
    diagrams: {},
    folders: {},
    services: {},
    activeDiagramId: null,
    past: [],
    future: [],
  });
  useElementPresetStore.setState({ presets: {} });
});

afterEach(() => {
  workspaceStorage.paused = false;
  defaultStorage.paused = false;
});

describe("useFileSystemStorage boot paths", () => {
  it("marks the folder connected and starts syncing when boot succeeds", async () => {
    mount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(status()).toBe("connected");
    expect(useFolderSyncStatusStore.getState().folderName).toBe("ws");
    expect(boot.setOnRemoteTabWrite).toHaveBeenCalledTimes(1);
    expect(boot.startFileSystemSync).toHaveBeenCalledTimes(1);
  });

  it("surfaces a boot conflict through the merge dialog instead of overwriting", async () => {
    const conflict = { valid: [diagram("a")], totalFilesScanned: 1, manifest: null };
    boot.bootFileSystem.mockResolvedValue(false);
    boot.awaitBootScan.mockResolvedValue(conflict);
    const { result } = mount();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.pendingMerge).toBe(true);
    expect(result.current.scanResult).toBe(conflict);
    expect(status()).toBe("connected");
  });

  it("toasts when the remembered folder is gone and un-pauses browser storage", async () => {
    boot.bootFileSystem.mockResolvedValue(false);
    adapter.missingFolderName = "gone";
    workspaceStorage.paused = true;
    mount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(workspaceStorage.paused).toBe(false);
  });

  it("seeds browser storage from in-memory diagrams when it holds nothing yet", async () => {
    boot.bootFileSystem.mockResolvedValue(false);
    await workspaceStorage.delete(PERSIST_KEY);
    useDiagramStore.setState({ diagrams: { a: diagram("a") } });
    mount();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    const saved = await workspaceStorage.getItem(PERSIST_KEY);
    expect(saved).not.toBeNull();
    expect(saved).toContain('"a"');
    await workspaceStorage.delete(PERSIST_KEY);
  });

  it("does not seed browser storage when there are no diagrams", async () => {
    boot.bootFileSystem.mockResolvedValue(false);
    await workspaceStorage.delete(PERSIST_KEY);
    mount();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(await workspaceStorage.getItem(PERSIST_KEY)).toBeNull();
  });

  it("escalates a permission error to 'error' but leaves needs_permission alone", async () => {
    await mountConnected();
    const onPermissionError = adapter.setPermissionErrorCallback.mock.calls[0][0] as () => void;
    act(() => onPermissionError());
    expect(status()).toBe("error");

    useFolderSyncStatusStore.setState({ status: "needs_permission" });
    act(() => onPermissionError());
    expect(status()).toBe("needs_permission");
  });

  it("goes back to the browser copy when the folder goes missing", async () => {
    await mountConnected();
    defaultStorage.paused = true;
    const onMissing = adapter.setFolderMissingCallback.mock.calls[0][0] as (n: string) => void;
    act(() => onMissing("lost"));
    expect(status()).toBe("disconnected");
    expect(useFolderSyncStatusStore.getState().folderName).toBeNull();
    expect(defaultStorage.paused).toBe(false);
    expect(toastError).toHaveBeenCalledTimes(1);
  });
});

describe("useFileSystemStorage remote tab writes", () => {
  async function remoteHandler() {
    const hook = await mountConnected();
    const handler = boot.setOnRemoteTabWrite.mock.calls[0][0] as () => Promise<void>;
    return { handler, result: hook.result };
  }
  const remoteWorkspace = { diagrams: { x: diagram("x") }, services: {}, folders: {} };

  it("opens the merge dialog when the folder manifest changed under this tab", async () => {
    const { handler, result } = await remoteHandler();
    adapter.loadWorkspace.mockResolvedValue({ ...remoteWorkspace, activeDiagramId: null });
    const scan = { valid: [diagram("x")], totalFilesScanned: 1, manifest: null };
    adapter.scanWorkspace.mockResolvedValue(scan);
    boot.getLastSyncedManifestFingerprint.mockReturnValue("stale");
    await act(async () => {
      await handler();
    });
    expect(result.current.pendingMerge).toBe(true);
    expect(result.current.scanResult).toBe(scan);
  });

  it("ignores a remote write when the workspace cannot be loaded", async () => {
    const { handler, result } = await remoteHandler();
    await act(async () => {
      await handler();
    });
    expect(adapter.scanWorkspace).not.toHaveBeenCalled();
    expect(result.current.pendingMerge).toBe(false);
  });

  it("does not throw when the follow-up scan fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { handler } = await remoteHandler();
    adapter.loadWorkspace.mockResolvedValue({ ...remoteWorkspace, activeDiagramId: null });
    adapter.scanWorkspace.mockRejectedValue(new Error("io"));
    boot.getLastSyncedManifestFingerprint.mockReturnValue("stale");
    await act(async () => {
      await handler();
    });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("useFileSystemStorage connect", () => {
  it("returns to disconnected when the user cancels the picker", async () => {
    adapter.connect.mockResolvedValue(false);
    const { result } = mount();
    await act(async () => {
      await result.current.connect();
    });
    expect(status()).toBe("disconnected");
    expect(adapter.scanWorkspace).not.toHaveBeenCalled();
  });

  it("writes the current diagrams and manifest into a brand-new empty folder", async () => {
    useDiagramStore.setState({ diagrams: {} });
    const { result } = mount();
    await act(async () => {
      await result.current.connect();
    });
    expect(adapter.writeManifest).toHaveBeenCalledTimes(1);
    expect(boot.startFileSystemSync).toHaveBeenCalled();
    expect(result.current.pendingMerge).toBe(false);
    expect(status()).toBe("connected");
  });

  it("asks before touching an empty folder when the app already has diagrams", async () => {
    useDiagramStore.setState({ diagrams: { a: diagram("a") } });
    const { result } = mount();
    await act(async () => {
      await result.current.connect();
    });
    expect(result.current.pendingMerge).toBe(true);
    expect(adapter.writeDiagram).not.toHaveBeenCalled();
    expect(adapter.writeManifest).not.toHaveBeenCalled();
  });

  it("starts syncing without a dialog when the folder holds only unrelated files", async () => {
    adapter.scanWorkspace.mockResolvedValue({ valid: [], totalFilesScanned: 4, manifest: null });
    const { result } = mount();
    await act(async () => {
      await result.current.connect();
    });
    expect(result.current.pendingMerge).toBe(false);
    expect(boot.startFileSystemSync).toHaveBeenCalled();
    expect(status()).toBe("connected");
  });

  it("asks the user when the folder already holds diagrams", async () => {
    adapter.scanWorkspace.mockResolvedValue({
      valid: [diagram("f")],
      totalFilesScanned: 1,
      manifest: null,
    });
    const { result } = mount();
    await act(async () => {
      await result.current.connect();
    });
    expect(result.current.pendingMerge).toBe(true);
    expect(result.current.scanResult?.valid).toHaveLength(1);
  });
});

describe("useFileSystemStorage reconnectWithPermission", () => {
  it("reports needs_permission when the user declines", async () => {
    adapter.requestReconnectPermission.mockResolvedValue(false);
    const { result } = mount();
    await act(async () => {
      await result.current.reconnectWithPermission();
    });
    expect(status()).toBe("needs_permission");
  });

  it("reports error when the decline came with a permission error", async () => {
    adapter.requestReconnectPermission.mockResolvedValue(false);
    adapter.hasPermissionError = true;
    const { result } = mount();
    await act(async () => {
      await result.current.reconnectWithPermission();
    });
    expect(status()).toBe("error");
  });

  it("loads the folder into the store, merges its presets and resumes syncing", async () => {
    useElementPresetStore.setState({ presets: {} });
    adapter.loadWorkspace.mockResolvedValue({
      diagrams: { r: diagram("r") },
      services: {},
      folders: {},
      activeDiagramId: "r",
      elementPresets: {},
    });
    const { result } = mount();
    await act(async () => {
      await result.current.reconnectWithPermission();
    });
    const state = useDiagramStore.getState();
    expect(Object.keys(state.diagrams)).toEqual(["r"]);
    expect(state.activeDiagramId).toBe("r");
    expect(boot.syncFoldersFromFilesystem).toHaveBeenCalled();
    expect(boot.startFileSystemSync).toHaveBeenCalled();
    expect(status()).toBe("connected");
  });
});

describe("useFileSystemStorage merge and overwrite", () => {
  const scan = (extra: Record<string, unknown> = {}) =>
    ({
      valid: [diagram("folder")],
      totalFilesScanned: 1,
      manifest: {
        folders: {},
        services: {},
        activeDiagramId: "folder",
        iconLibrary: {},
        ...extra,
      },
    }) as never;

  async function withDialog(s: unknown) {
    adapter.scanWorkspace.mockResolvedValue(s as Record<string, unknown>);
    const hook = mount();
    await act(async () => {
      await hook.result.current.connect();
    });
    return hook;
  }

  it("merge keeps local diagrams, adds the folder's, flushes and closes the dialog", async () => {
    useDiagramStore.setState({ diagrams: { local: diagram("local") } });
    const { result } = await withDialog(scan());
    await act(async () => {
      await result.current.confirmMerge();
    });
    expect(Object.keys(useDiagramStore.getState().diagrams).sort()).toEqual(["folder", "local"]);
    expect(boot.flushWorkspaceToConnectedFolder).toHaveBeenCalledTimes(1);
    expect(result.current.pendingMerge).toBe(false);
    expect(result.current.scanResult).toBeNull();
  });

  it("merge aborts before touching the store when the browser backup fails", async () => {
    useDiagramStore.setState({ diagrams: { local: diagram("local") } });
    const { result } = await withDialog(scan());
    flush.browser.mockResolvedValue(false);
    await act(async () => {
      await result.current.confirmMerge();
    });
    expect(Object.keys(useDiagramStore.getState().diagrams)).toEqual(["local"]);
    expect(boot.flushWorkspaceToConnectedFolder).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(result.current.pendingMerge).toBe(true);
  });

  it("merge keeps the dialog open when the folder flush fails", async () => {
    useDiagramStore.setState({ diagrams: { local: diagram("local") } });
    const { result } = await withDialog(scan());
    boot.flushWorkspaceToConnectedFolder.mockResolvedValue(false);
    await act(async () => {
      await result.current.confirmMerge();
    });
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(result.current.pendingMerge).toBe(true);
    expect(result.current.mergeInProgress).toBe(false);
  });

  it("merge reports a generic failure when something throws", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    useDiagramStore.setState({ diagrams: { local: diagram("local") } });
    const { result } = await withDialog(scan());
    boot.flushWorkspaceToConnectedFolder.mockRejectedValue(new Error("boom"));
    await act(async () => {
      await result.current.confirmMerge();
    });
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(result.current.mergeInProgress).toBe(false);
    err.mockRestore();
  });

  it("overwrite replaces local diagrams, services and active diagram with the folder's", async () => {
    useDiagramStore.setState({ diagrams: { local: diagram("local") }, activeDiagramId: "local" });
    const { result } = await withDialog(scan());
    await act(async () => {
      await result.current.confirmOverwrite();
    });
    const state = useDiagramStore.getState();
    expect(Object.keys(state.diagrams)).toEqual(["folder"]);
    expect(state.activeDiagramId).toBe("folder");
    expect(result.current.pendingMerge).toBe(false);
  });

  it("overwrite adopts the folder's presets wholesale", async () => {
    useElementPresetStore.setState({ presets: { stale: {} as never } });
    const { result } = await withDialog(scan({ elementPresets: {} }));
    await act(async () => {
      await result.current.confirmOverwrite();
    });
    expect(useElementPresetStore.getState().presets).not.toHaveProperty("stale");
  });

  it("overwrite leaves the local diagrams alone when the backup fails", async () => {
    useDiagramStore.setState({ diagrams: { local: diagram("local") } });
    const { result } = await withDialog(scan());
    flush.browser.mockResolvedValue(false);
    await act(async () => {
      await result.current.confirmOverwrite();
    });
    expect(Object.keys(useDiagramStore.getState().diagrams)).toEqual(["local"]);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("overwrite keeps the dialog open when the flush fails", async () => {
    const { result } = await withDialog(scan());
    boot.flushWorkspaceToConnectedFolder.mockResolvedValue(false);
    await act(async () => {
      await result.current.confirmOverwrite();
    });
    expect(result.current.pendingMerge).toBe(true);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("overwrite reports a generic failure when something throws", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const { result } = await withDialog(scan());
    boot.flushWorkspaceToConnectedFolder.mockRejectedValue(new Error("boom"));
    await act(async () => {
      await result.current.confirmOverwrite();
    });
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(result.current.overwriteInProgress).toBe(false);
    err.mockRestore();
  });

  it("push to an empty folder writes every diagram and the manifest", async () => {
    useDiagramStore.setState({ diagrams: { a: diagram("a"), b: diagram("b") } });
    const { result } = await withDialog({ valid: [], totalFilesScanned: 0, manifest: null });
    expect(result.current.pendingMerge).toBe(true);
    await act(async () => {
      await result.current.confirmPushToEmptyFolder();
    });
    expect(adapter.writeDiagram).toHaveBeenCalledTimes(2);
    expect(adapter.writeManifest).toHaveBeenCalledTimes(1);
    expect(result.current.pendingMerge).toBe(false);
  });

  it("push aborts without writing when the browser backup fails", async () => {
    useDiagramStore.setState({ diagrams: { a: diagram("a") } });
    const { result } = await withDialog({ valid: [], totalFilesScanned: 0, manifest: null });
    flush.browser.mockResolvedValue(false);
    await act(async () => {
      await result.current.confirmPushToEmptyFolder();
    });
    expect(adapter.writeDiagram).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("push reports a failed write and releases the in-progress flag", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    useDiagramStore.setState({ diagrams: { a: diagram("a") } });
    const { result } = await withDialog({ valid: [], totalFilesScanned: 0, manifest: null });
    adapter.writeDiagram.mockRejectedValueOnce(new Error("disk full"));
    await act(async () => {
      await result.current.confirmPushToEmptyFolder();
    });
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(result.current.pushInProgress).toBe(false);
    err.mockRestore();
  });

  it("confirm actions do nothing without a pending scan", async () => {
    const { result } = mount();
    await act(async () => {
      await result.current.confirmMerge();
      await result.current.confirmOverwrite();
      await result.current.confirmPushToEmptyFolder();
    });
    expect(flush.browser).not.toHaveBeenCalled();
  });

  it("cancelling the dialog does not disconnect", async () => {
    const { result } = await withDialog(scan());
    act(() => result.current.cancelMerge());
    expect(result.current.pendingMerge).toBe(false);
    expect(result.current.scanResult).toBeNull();
    expect(adapter.disconnect).not.toHaveBeenCalled();
  });
});

describe("useFileSystemStorage disconnect", () => {
  it("requesting and cancelling toggles the confirmation", () => {
    const { result } = mount();
    act(() => result.current.requestDisconnect());
    expect(result.current.pendingDisconnect).toBe(true);
    act(() => result.current.cancelDisconnect());
    expect(result.current.pendingDisconnect).toBe(false);
  });

  it("disconnect without backup wipes the store and browser copy", async () => {
    useDiagramStore.setState({ diagrams: { a: diagram("a") } });
    await workspaceStorage.forceSave(PERSIST_KEY, { state: {}, version: 1 });
    const { result } = mount();
    await act(async () => {
      await result.current.confirmDisconnectWithoutBackup();
    });
    expect(useDiagramStore.getState().diagrams).toEqual({});
    expect(await workspaceStorage.getItem(PERSIST_KEY)).toBeNull();
    expect(adapter.disconnect).toHaveBeenCalledTimes(1);
    expect(status()).toBe("disconnected");
  });

  it("disconnect with backup stops with an error status when the quota write fails", async () => {
    flush.browser.mockResolvedValue(false);
    const { result } = mount();
    act(() => result.current.requestDisconnect());
    await act(async () => {
      await result.current.confirmDisconnectWithBackup();
    });
    expect(adapter.disconnect).not.toHaveBeenCalled();
    expect(status()).toBe("error");
    expect(result.current.pendingDisconnect).toBe(false);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("disconnect with backup refuses when the saved copy is missing", async () => {
    await workspaceStorage.delete(PERSIST_KEY);
    const { result } = mount();
    await act(async () => {
      await result.current.confirmDisconnectWithBackup();
    });
    expect(adapter.disconnect).not.toHaveBeenCalled();
    expect(status()).toBe("error");
  });

  it("disconnect with backup refuses when the saved copy is not a persisted store", async () => {
    await workspaceStorage.forceSave(PERSIST_KEY, { nope: true });
    const { result } = mount();
    await act(async () => {
      await result.current.confirmDisconnectWithBackup();
    });
    expect(adapter.disconnect).not.toHaveBeenCalled();
    expect(status()).toBe("error");
    await workspaceStorage.delete(PERSIST_KEY);
  });

  it("disconnect with backup disconnects once the verified copy exists", async () => {
    await workspaceStorage.forceSave(PERSIST_KEY, { state: { diagrams: {} }, version: 1 });
    const { result } = mount();
    await act(async () => {
      await result.current.confirmDisconnectWithBackup();
    });
    expect(adapter.disconnect).toHaveBeenCalledTimes(1);
    expect(boot.resetBootState).toHaveBeenCalled();
    expect(status()).toBe("disconnected");
    expect(result.current.disconnectInProgress).toBe(false);
    await workspaceStorage.delete(PERSIST_KEY);
  });
});

describe("useFileSystemStorage syncFromFolder", () => {
  it("does nothing while no folder is connected", async () => {
    const { result } = mount();
    await act(async () => {
      await result.current.syncFromFolder();
    });
    expect(adapter.loadWorkspace).not.toHaveBeenCalled();
  });

  it("replaces the store with the folder's workspace and clears undo history", async () => {
    adapter.isConnected = true;
    adapter.loadWorkspace.mockResolvedValue({
      diagrams: { r: diagram("r") },
      services: {},
      folders: {},
      activeDiagramId: "r",
    });
    useDiagramStore.setState({ past: [{} as never] });
    const { result } = mount();
    await act(async () => {
      await result.current.syncFromFolder();
    });
    expect(Object.keys(useDiagramStore.getState().diagrams)).toEqual(["r"]);
    expect(useDiagramStore.getState().past).toEqual([]);
    expect(result.current.syncing).toBe(false);
  });

  it("falls back to scanning diagram files when there is no manifest", async () => {
    adapter.isConnected = true;
    adapter.loadWorkspace.mockResolvedValue(null);
    adapter.scanWorkspace.mockResolvedValue({
      valid: [diagram("s")],
      totalFilesScanned: 1,
      manifest: null,
    });
    const { result } = mount();
    await act(async () => {
      await result.current.syncFromFolder();
    });
    expect(Object.keys(useDiagramStore.getState().diagrams)).toEqual(["s"]);
  });

  it("flags an error status when the folder cannot be read", async () => {
    adapter.isConnected = true;
    adapter.loadWorkspace.mockRejectedValue(new Error("io"));
    const { result } = mount();
    await act(async () => {
      await result.current.syncFromFolder();
    });
    expect(status()).toBe("error");
    expect(result.current.syncing).toBe(false);
  });
});
