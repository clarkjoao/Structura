import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const adapter = vi.hoisted(() => ({
  isConnected: true,
  needsPermission: false,
  hasPermissionError: false,
  folderName: "ws" as string | null,
  pendingFolderName: null as string | null,
  missingFolderName: null as string | null,
  tryReconnect: vi.fn(async () => false),
  connect: vi.fn(async () => true),
  loadWorkspace: vi.fn<() => Promise<unknown>>(async () => null),
  scanWorkspace: vi.fn(async () => ({ valid: [], totalFilesScanned: 0, manifest: null })),
  setPermissionErrorCallback: vi.fn(),
  setFolderMissingCallback: vi.fn(),
  setFolders: vi.fn(),
  computePathSegments: vi.fn(() => [] as string[]),
}));

const remote = vi.hoisted(() => ({ cb: null as (() => void) | null }));

vi.hoisted(() => {
  Object.defineProperty(globalThis, "showDirectoryPicker", { value: () => {}, configurable: true });
});

vi.mock("./FileSystemAdapter", () => ({ fileSystemAdapter: adapter }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));
vi.mock("./fileSystemBoot", async (importActual) => {
  const actual = await importActual<typeof import("./fileSystemBoot")>();
  return {
    ...actual,
    setOnRemoteTabWrite: (cb: (() => void) | null) => {
      remote.cb = cb;
      actual.setOnRemoteTabWrite(cb);
    },
  };
});

import "@/features/elements/bootstrap";
import { useDiagramStore } from "@/features/diagram";
import { useIconStore } from "@/features/diagram/store";
import { useElementPresetStore } from "@/features/element-presets";
import { resetBootState, startFileSystemSync, stopFileSystemSync } from "./fileSystemBoot";
import { useFileSystemStorage } from "./useFileSystemStorage";

beforeEach(() => {
  vi.clearAllMocks();
  adapter.isConnected = true;
  resetBootState();
  useDiagramStore.setState({ diagrams: {}, folders: {}, services: {}, activeDiagramId: null });
});

afterEach(() => {
  stopFileSystemSync();
  resetBootState();
});

describe("a remote tab write before this tab has written anything", () => {
  it("does not open the merge dialog when the folder still matches what this tab loaded", async () => {
    const hook = renderHook(() => useFileSystemStorage());
    startFileSystemSync();
    adapter.loadWorkspace.mockResolvedValue({
      diagrams: {},
      services: {},
      folders: {},
      activeDiagramId: null,
      elementPresets: useElementPresetStore.getState().presets,
      iconLibrary: useIconStore.getState().icons,
    });

    await remote.cb?.();

    expect(adapter.loadWorkspace).toHaveBeenCalled();
    expect(adapter.scanWorkspace).not.toHaveBeenCalled();
    hook.unmount();
  });

  it("still opens the merge dialog when the folder really differs", async () => {
    const hook = renderHook(() => useFileSystemStorage());
    startFileSystemSync();
    adapter.loadWorkspace.mockResolvedValue({
      diagrams: { other: {} },
      services: {},
      folders: {},
      activeDiagramId: null,
    });

    await remote.cb?.();

    expect(adapter.scanWorkspace).toHaveBeenCalledTimes(1);
    hook.unmount();
  });
});
