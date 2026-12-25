import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const adapter = vi.hoisted(() => ({
  isConnected: true,
  folderName: "",
  checkPermission: vi.fn(async () => true),
  ensureFolderExists: vi.fn(async () => true),
  setFolders: vi.fn(),
  computePathSegments: vi.fn(() => [] as string[]),
  deleteAtSegments: vi.fn(async () => undefined),
  writeDiagramStaged: vi.fn(async (diagram: { id: string }) => ({ id: diagram.id })),
  rollbackStagedDiagrams: vi.fn(async () => undefined),
  writeManifestWithRetry: vi.fn(async () => true),
  commitStagedDiagrams: vi.fn(async () => true),
}));

vi.mock("./FileSystemAdapter", () => ({ fileSystemAdapter: adapter }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));

import "@/features/elements/bootstrap";
import { useDiagramStore, VIEWPORT_DEBOUNCE_MS } from "@/features/diagram";
import {
  hasUnflushedFolderChanges,
  startFileSystemSync,
  stopFileSystemSync,
} from "./fileSystemBoot";
import { useFolderSyncStatusStore } from "./folderSyncStatus.store";

/** Lets the debounce fire and the flush chain's awaits run. */
async function settle(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

describe("folder sync writes", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    useFolderSyncStatusStore.setState({ status: "connected", lastWrite: "unknown" });
    const store = useDiagramStore.getState();
    const diagram = store.addDiagram(`Folder ${Math.random()}`, "context");
    store.openDiagram(diagram.id);
    startFileSystemSync();
  });

  afterEach(() => {
    stopFileSystemSync();
    vi.useRealTimers();
  });

  it("reports a failed manifest write and writes the same change again on the retry", async () => {
    adapter.writeManifestWithRetry.mockResolvedValueOnce(false);
    useDiagramStore.getState().addComponent("container", "Api", null, { x: 0, y: 0 });
    await settle(VIEWPORT_DEBOUNCE_MS + 10);

    expect(useFolderSyncStatusStore.getState().lastWrite).toBe("failed");
    expect(adapter.rollbackStagedDiagrams).toHaveBeenCalled();
    const writesBefore = adapter.writeDiagramStaged.mock.calls.length;

    // No further edit: the retry alone writes the rolled-back change.
    await settle(15_000 + VIEWPORT_DEBOUNCE_MS + 10);
    expect(adapter.writeDiagramStaged.mock.calls.length).toBeGreaterThan(writesBefore);
    expect(useFolderSyncStatusStore.getState().lastWrite).toBe("ok");
  });

  it("reports a write that went through", async () => {
    useDiagramStore.getState().addComponent("container", "Web", null, { x: 0, y: 0 });
    await settle(VIEWPORT_DEBOUNCE_MS + 10);
    expect(useFolderSyncStatusStore.getState().lastWrite).toBe("ok");
  });

  it("forgets the result when the folder is no longer connected", () => {
    useFolderSyncStatusStore.setState({ lastWrite: "failed" });
    useFolderSyncStatusStore.getState().setStatus("disconnected");
    expect(useFolderSyncStatusStore.getState().lastWrite).toBe("unknown");
  });
});

describe("hasUnflushedFolderChanges", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    useFolderSyncStatusStore.setState({ status: "connected", lastWrite: "unknown" });
    const diagram = useDiagramStore.getState().addDiagram(`Pending ${Math.random()}`, "context");
    useDiagramStore.getState().openDiagram(diagram.id);
    startFileSystemSync();
  });

  afterEach(() => {
    stopFileSystemSync();
    vi.useRealTimers();
  });

  it("is false when the folder has everything", () => {
    expect(hasUnflushedFolderChanges()).toBe(false);
  });

  it("is true for an edit still inside the debounce, and false once it is written", async () => {
    useDiagramStore.getState().addComponent("container", "Api", null, { x: 0, y: 0 });
    expect(hasUnflushedFolderChanges()).toBe(true);

    await settle(VIEWPORT_DEBOUNCE_MS + 10);
    expect(hasUnflushedFolderChanges()).toBe(false);
  });

  it("stays true while a failed write waits for its retry", async () => {
    adapter.writeManifestWithRetry.mockResolvedValueOnce(false);
    useDiagramStore.getState().addComponent("container", "Api", null, { x: 0, y: 0 });
    await settle(VIEWPORT_DEBOUNCE_MS + 10);
    expect(hasUnflushedFolderChanges()).toBe(true);

    await settle(15_000 + VIEWPORT_DEBOUNCE_MS + 10);
    expect(hasUnflushedFolderChanges()).toBe(false);
  });

  it("ignores a pan or zoom, which is never written on its own", () => {
    useDiagramStore.getState().updateViewport({ x: 40, y: 40, zoom: 1.5 });
    expect(hasUnflushedFolderChanges()).toBe(false);
  });

  it("is false when folder sync is not running, since there is nothing to compare to", () => {
    stopFileSystemSync();
    useDiagramStore.getState().addComponent("container", "Api", null, { x: 0, y: 0 });
    expect(hasUnflushedFolderChanges()).toBe(false);
  });
});
