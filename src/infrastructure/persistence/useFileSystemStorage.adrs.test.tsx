import { act, renderHook } from "@testing-library/react";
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
  scanWorkspace: vi.fn<() => Promise<unknown>>(async () => null),
  setPermissionErrorCallback: vi.fn(),
  setFolderMissingCallback: vi.fn(),
  setFolders: vi.fn(),
  computePathSegments: vi.fn(() => [] as string[]),
  checkPermission: vi.fn(async () => true),
  ensureFolderExists: vi.fn(async () => true),
  writeDiagramStaged: vi.fn(async (d: { id: string }) => ({ id: d.id })),
  rollbackStagedDiagrams: vi.fn(async () => undefined),
  writeManifestWithRetry: vi.fn(async () => true),
  commitStagedDiagrams: vi.fn(async () => true),
  disconnect: vi.fn(async () => undefined),
}));

vi.hoisted(() => {
  Object.defineProperty(globalThis, "showDirectoryPicker", { value: () => {}, configurable: true });
});

vi.mock("./FileSystemAdapter", () => ({ fileSystemAdapter: adapter }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));

import "@/features/elements/bootstrap";
import { useDiagramStore } from "@/features/diagram";
import type { Diagram } from "@/features/diagram";
import type { AdrRecord } from "@/features/diagram/model/adr.types";
import { stopFileSystemSync, resetBootState } from "./fileSystemBoot";
import { useFolderSyncStatusStore } from "./folderSyncStatus.store";
import { useFileSystemStorage } from "./useFileSystemStorage";

function adr(id: string, updatedAt = 1, title = id): AdrRecord {
  return {
    id,
    number: 1,
    title,
    status: "proposed",
    context: "",
    decision: "",
    consequences: "",
    links: [],
    createdAt: 1,
    updatedAt,
  };
}

function diagram(id: string): Diagram {
  return {
    id,
    name: id,
    level: "context",
    snapshot: { components: {}, connections: {}, flows: {}, iconLibrary: {} },
    nodeLayouts: {},
    edgeLayouts: {},
    viewport: { x: 0, y: 0, zoom: 1 },
  } as Diagram;
}

function manifest(extra: Record<string, unknown> = {}) {
  return {
    version: 2,
    createdAt: "",
    updatedAt: "",
    diagramIds: ["disk"],
    services: {},
    folders: {},
    activeDiagramId: "disk",
    ...extra,
  };
}

/** Connects with a folder holding one diagram so the merge/overwrite dialog state is set. */
async function connectWithScan(manifestExtra: Record<string, unknown>) {
  adapter.scanWorkspace.mockResolvedValue({
    valid: [diagram("disk")],
    invalid: [],
    totalFilesScanned: 1,
    manifest: manifest(manifestExtra),
  });
  const hook = renderHook(() => useFileSystemStorage());
  await act(async () => {
    await hook.result.current.connect();
  });
  return hook;
}

beforeEach(() => {
  vi.clearAllMocks();
  adapter.isConnected = true;
  adapter.loadWorkspace.mockResolvedValue(null);
  resetBootState();
  useFolderSyncStatusStore.setState({ status: "connected", folderName: "ws" });
  useDiagramStore.setState({
    diagrams: { mine: diagram("mine") },
    folders: {},
    services: {},
    adrs: { local: adr("local", 5, "local"), both: adr("both", 5, "local") },
    activeDiagramId: "mine",
  });
});

afterEach(() => {
  stopFileSystemSync();
  resetBootState();
});

describe("folder sync of ADRs", () => {
  it("merge keeps local records, adds the folder's and keeps the newer one on a clash", async () => {
    const hook = await connectWithScan({
      adrs: { disk: adr("disk"), both: adr("both", 9, "remote") },
    });
    await act(async () => {
      await hook.result.current.confirmMerge();
    });

    const adrs = useDiagramStore.getState().adrs;
    expect(Object.keys(adrs).sort()).toEqual(["both", "disk", "local"]);
    expect(adrs.both?.title).toBe("remote");
    const calls = adapter.writeManifestWithRetry.mock.calls as unknown as [{ adrs?: object }][];
    const written = calls[calls.length - 1]?.[0];
    expect(Object.keys(written?.adrs ?? {}).sort()).toEqual(["both", "disk", "local"]);
  });

  it("overwrite replaces the local records with the folder's", async () => {
    const hook = await connectWithScan({ adrs: { disk: adr("disk") } });
    await act(async () => {
      await hook.result.current.confirmOverwrite();
    });

    expect(Object.keys(useDiagramStore.getState().adrs)).toEqual(["disk"]);
  });

  it("merge and overwrite leave the local records when the manifest predates ADRs", async () => {
    const merged = await connectWithScan({});
    await act(async () => {
      await merged.result.current.confirmMerge();
    });
    expect(Object.keys(useDiagramStore.getState().adrs).sort()).toEqual(["both", "local"]);

    const overwritten = await connectWithScan({});
    await act(async () => {
      await overwritten.result.current.confirmOverwrite();
    });
    expect(Object.keys(useDiagramStore.getState().adrs).sort()).toEqual(["both", "local"]);
  });

  it("syncFromFolder takes the folder's records", async () => {
    adapter.loadWorkspace.mockResolvedValue({
      diagrams: { disk: diagram("disk") },
      services: {},
      folders: {},
      activeDiagramId: "disk",
      adrs: { disk: adr("disk") },
    });
    const hook = renderHook(() => useFileSystemStorage());
    await act(async () => {
      await hook.result.current.syncFromFolder();
    });

    expect(Object.keys(useDiagramStore.getState().adrs)).toEqual(["disk"]);
  });

  it("disconnecting without a backup empties the records", async () => {
    const hook = renderHook(() => useFileSystemStorage());
    await act(async () => {
      await hook.result.current.confirmDisconnectWithoutBackup();
    });

    expect(useDiagramStore.getState().adrs).toEqual({});
  });
});
