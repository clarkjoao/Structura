import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Diagram, Folder } from "@/features/diagram";
import { FileSystemAdapter } from "./FileSystemAdapter";
import { createMemoryFs } from "./__testing__/memoryFileSystem";

type Internals = { handle: FileSystemDirectoryHandle | null };
type Perm = "granted" | "denied" | "prompt";

function handleWith(
  root: FileSystemDirectoryHandle,
  perms: { query?: () => Promise<Perm>; request?: () => Promise<Perm>; entries?: () => unknown },
): FileSystemDirectoryHandle {
  return {
    ...(root as object),
    queryPermission: perms.query ?? (async () => "granted"),
    requestPermission: perms.request ?? (async () => "granted"),
    ...(perms.entries ? { entries: perms.entries } : {}),
  } as unknown as FileSystemDirectoryHandle;
}

function diagram(id: string, folderId?: string): Diagram {
  return {
    id,
    name: id,
    level: "context",
    createdAt: 1,
    updatedAt: 2,
    folderId,
    snapshot: { components: {}, connections: {}, flows: {}, iconLibrary: {} },
    nodeLayouts: {},
    edgeLayouts: {},
    viewport: { x: 0, y: 0, zoom: 1 },
  } as Diagram;
}

function connected(perms: Parameters<typeof handleWith>[1] = {}) {
  const fs = createMemoryFs();
  const adapter = new FileSystemAdapter();
  (adapter as unknown as Internals).handle = handleWith(fs.rootHandle, perms);
  return { adapter, fs };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("permission checks", () => {
  it("reports no permission, without a callback, when nothing is connected", async () => {
    const adapter = new FileSystemAdapter();
    const cb = vi.fn();
    adapter.setPermissionErrorCallback(cb);
    expect(await adapter.checkPermission()).toBe(false);
    expect(cb).not.toHaveBeenCalled();
    expect(adapter.isConnected).toBe(false);
    expect(adapter.folderName).toBeNull();
  });

  it("flags a revoked grant, tells the UI each time, and clears the flag once granted again", async () => {
    let state: Perm = "denied";
    const { adapter } = connected({ query: async () => state });
    const cb = vi.fn();
    adapter.setPermissionErrorCallback(cb);

    expect(await adapter.checkPermission()).toBe(false);
    expect(await adapter.checkPermission()).toBe(false);
    expect(cb).toHaveBeenCalledTimes(2);
    expect(adapter.hasPermissionError).toBe(true);
    // a handle with an error is not "connected": writes would fail
    expect(adapter.isConnected).toBe(false);

    state = "granted";
    expect(await adapter.checkPermission()).toBe(true);
    expect(adapter.hasPermissionError).toBe(false);
    expect(adapter.isConnected).toBe(true);
  });

  it("treats a throwing permission query as lost access", async () => {
    const { adapter } = connected({
      query: async () => {
        throw new Error("gone");
      },
    });
    const cb = vi.fn();
    adapter.setPermissionErrorCallback(cb);
    expect(await adapter.checkPermission()).toBe(false);
    expect(cb).toHaveBeenCalledOnce();
    expect(adapter.hasPermissionError).toBe(true);
  });
});

describe("writes after permission is lost", () => {
  it("refuses to write a diagram, raises the flag and writes nothing", async () => {
    const { adapter, fs } = connected({ query: async () => "prompt" });
    const cb = vi.fn();
    adapter.setPermissionErrorCallback(cb);
    expect(await adapter.writeDiagram(diagram("d1"))).toBe(false);
    expect(cb).toHaveBeenCalledOnce();
    expect(adapter.hasPermissionError).toBe(true);
    expect(fs.hasFile("d1.json")).toBe(false);
  });

  it("refuses the manifest and the sidecar the same way", async () => {
    const { adapter, fs } = connected({ query: async () => "denied" });
    const cb = vi.fn();
    adapter.setPermissionErrorCallback(cb);
    expect(await adapter.writeManifest({} as never)).toBe(false);
    expect(await adapter.writeSidecar([], "a.walk.json", { x: 1 })).toBe(false);
    expect(cb).toHaveBeenCalledTimes(2);
    expect(fs.listNames()).toEqual([]);
  });

  it("does nothing when no folder is connected", async () => {
    const adapter = new FileSystemAdapter();
    expect(await adapter.writeDiagram(diagram("d"))).toBe(false);
    expect(await adapter.writeManifest({} as never)).toBe(false);
    expect(await adapter.writeDiagramStaged(diagram("d"))).toBeNull();
    expect(await adapter.commitStagedDiagrams([{} as never])).toBe(false);
    expect(await adapter.readManifest()).toBeNull();
    expect(await adapter.loadWorkspace()).toBeNull();
    expect(await adapter.scanSidecars(".walk.json")).toEqual([]);
    expect(await adapter.createDirectory("f")).toBe(false);
    expect(await adapter.cleanupOrphanedTempFiles()).toBe(0);
    expect([...(await adapter.scanDirectoryStructure())]).toEqual([]);
    await expect(adapter.scanWorkspace()).rejects.toThrow();
  });

  it("retries the manifest write and gives up after the last attempt", async () => {
    vi.useFakeTimers();
    let calls = 0;
    const { adapter } = connected({
      query: async () => {
        calls += 1;
        return "denied";
      },
    });
    const pending = adapter.writeManifestWithRetry({} as never, 3);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await pending).toBe(false);
    expect(calls).toBe(3);
  });

  it("stops retrying as soon as a write succeeds", async () => {
    vi.useFakeTimers();
    let n = 0;
    const { adapter, fs } = connected({ query: async () => (++n < 2 ? "denied" : "granted") });
    const pending = adapter.writeManifestWithRetry({ version: 1 } as never, 5);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await pending).toBe(true);
    expect(n).toBe(2);
    expect(fs.hasFile("structura-manifest.json")).toBe(true);
  });
});

describe("a folder that disappeared", () => {
  it("is dropped from the connection and reported once, by name", async () => {
    const gone = () => {
      throw new DOMException("gone", "NotFoundError");
    };
    const { adapter } = connected({ entries: gone });
    const cb = vi.fn();
    adapter.setFolderMissingCallback(cb);
    expect(await adapter.ensureFolderExists()).toBe(false);
    expect(cb).toHaveBeenCalledWith("workspace");
    expect(adapter.missingFolderName).toBe("workspace");
    expect(adapter.isConnected).toBe(false);
    // nothing connected any more: the second answer is quiet
    expect(await adapter.ensureFolderExists()).toBe(false);
    expect(cb).toHaveBeenCalledOnce();
  });

  it("is still there when the probe fails for another reason", async () => {
    const { adapter } = connected({
      entries: () => {
        throw new Error("transient");
      },
    });
    expect(await adapter.ensureFolderExists()).toBe(true);
    expect(adapter.missingFolderName).toBeNull();
  });
});

describe("connecting and reconnecting", () => {
  afterEach(async () => {
    await new FileSystemAdapter().disconnect();
    delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  });

  it("returns false when the browser has no directory picker or the user cancels", async () => {
    const adapter = new FileSystemAdapter();
    expect(await adapter.connect()).toBe(false);
    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => {
      throw new DOMException("cancelled", "AbortError");
    };
    expect(await adapter.connect()).toBe(false);
    expect(adapter.isConnected).toBe(false);
  });

  it("refuses a folder that will not grant readwrite", async () => {
    const fs = createMemoryFs();
    const denied = handleWith(fs.rootHandle, {
      query: async () => "prompt",
      request: async () => "denied",
    });
    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () =>
      denied;
    const adapter = new FileSystemAdapter();
    expect(await adapter.connect()).toBe(false);
    expect(adapter.folderName).toBeNull();
  });

  it("has nothing to reconnect to before any folder was picked", async () => {
    const adapter = new FileSystemAdapter();
    expect(await adapter.tryReconnect()).toBe(false);
    expect(adapter.needsPermission).toBe(false);
    expect(adapter.pendingFolderName).toBeNull();
    await expect(adapter.disconnect()).resolves.toBeUndefined();
  });
});

describe("pending handle", () => {
  it("has nothing to request when no handle is known", async () => {
    expect(await new FileSystemAdapter().requestReconnectPermission()).toBe(false);
  });

  it("activates the held handle when the user grants access, and stays put when they refuse", async () => {
    const { adapter } = connected({ query: async () => "denied", request: async () => "denied" });
    expect(await adapter.requestReconnectPermission()).toBe(false);

    const fs = createMemoryFs();
    const granting = new FileSystemAdapter();
    (granting as unknown as Internals).handle = handleWith(fs.rootHandle, {
      request: async () => "granted",
    });
    expect(await granting.requestReconnectPermission()).toBe(true);
    expect(granting.hasPermissionError).toBe(false);
  });

  it("treats a throwing request as a refusal", async () => {
    const { adapter } = connected({
      request: async () => {
        throw new Error("no gesture");
      },
    });
    expect(await adapter.requestReconnectPermission()).toBe(false);
  });
});

describe("folders on disk", () => {
  const folders: Record<string, Folder> = {
    a: { id: "a", name: "A", parentId: null } as Folder,
    b: { id: "b", name: "B", parentId: "a" } as Folder,
  };

  it("files a diagram under the ids of its folder chain, not their names", async () => {
    const { adapter, fs } = connected();
    adapter.setFolders(folders);
    expect(adapter.computePathSegments(diagram("d", "b"))).toEqual(["a", "b"]);
    expect(adapter.computePathSegments(diagram("d", "unknown"))).toEqual([]);
    expect(adapter.resolveSegmentsForFolder(null)).toEqual([]);
    expect(adapter.resolveSegmentsForFolder("a")).toEqual(["a"]);

    expect(await adapter.writeDiagram(diagram("d", "b"))).toBe(true);
    expect(fs.hasFile("a/b/d.json")).toBe(true);

    await adapter.deleteAtSegments("d", ["a", "b"]);
    expect(fs.hasFile("a/b/d.json")).toBe(false);
    // deleting what is not there is not an error
    await expect(adapter.deleteAtSegments("d", ["a", "b"])).resolves.toBeUndefined();
  });

  it("lists only valid folder ids as the folder structure and creates directories on request", async () => {
    const { adapter } = connected();
    expect(await adapter.createDirectory("f1")).toBe(true);
    expect(await adapter.createDirectory("f2")).toBe(true);
    const ids = await adapter.scanDirectoryStructure();
    expect([...ids].sort()).toEqual(["f1", "f2"]);
  });
});

describe("sidecars", () => {
  it("writes, scans (including unreadable ones) and removes a sidecar", async () => {
    const { adapter, fs } = connected();
    expect(await adapter.writeSidecar([], "w1.walk.json", { steps: 2 })).toBe(true);
    expect(fs.readFile("w1.walk.json")).toContain('"steps": 2');

    // a corrupt file next to it is reported, not skipped
    fs.seedTemp("w2.walk.json", "{not json", 1);
    const found = await adapter.scanSidecars(".walk.json");
    const byId = Object.fromEntries(found.map((f) => [f.id, f]));
    expect(byId.w1.raw).toEqual({ steps: 2 });
    expect(byId.w2).toMatchObject({ raw: null, unreadable: true });

    expect(await adapter.deleteSidecarAtSegments([], "w1.walk.json")).toBe(true);
    expect(fs.hasFile("w1.walk.json")).toBe(false);
    // already gone counts as removed
    expect(await adapter.deleteSidecarAtSegments([], "w1.walk.json")).toBe(true);
  });

  it("leaves a deletion marker when the file cannot be removed", async () => {
    const fs = createMemoryFs();
    const adapter = new FileSystemAdapter();
    const root = fs.rootHandle;
    const stuck = {
      ...(root as object),
      removeEntry: async () => {
        throw new Error("locked");
      },
    } as unknown as FileSystemDirectoryHandle;
    (adapter as unknown as Internals).handle = stuck;
    const file = await root.getFileHandle("w.walk.json", { create: true });
    const w = await file.createWritable();
    await w.write("{}");
    await w.close();

    expect(await adapter.deleteSidecarAtSegments([], "w.walk.json")).toBe(true);
    expect(JSON.parse(fs.readFile("w.walk.json")!)).toEqual({ deleted: true });
  });

  it("reports a missing directory as already deleted, and no handle as not deleted", async () => {
    expect(await new FileSystemAdapter().deleteSidecarAtSegments([], "x")).toBe(false);
    const fs = createMemoryFs();
    const adapter = new FileSystemAdapter();
    (adapter as unknown as Internals).handle = {
      getDirectoryHandle: async () => {
        throw new Error("nope");
      },
    } as unknown as FileSystemDirectoryHandle;
    expect(await adapter.deleteSidecarAtSegments(["a"], "x")).toBe(true);
    expect(fs.listNames()).toEqual([]);
  });
});

describe("two-phase commit with a native move", () => {
  function withMove(fs: ReturnType<typeof createMemoryFs>, move: (...a: unknown[]) => unknown) {
    const adapter = new FileSystemAdapter();
    const root = fs.rootHandle;
    (adapter as unknown as Internals).handle = {
      ...(root as object),
      getFileHandle: async (name: string, opts?: { create?: boolean }) => {
        const h = await root.getFileHandle(name, opts);
        return { ...(h as object), move } as unknown as FileSystemFileHandle;
      },
    } as unknown as FileSystemDirectoryHandle;
    return adapter;
  }

  it("falls back from the two-argument move to the one-argument form", async () => {
    const fs = createMemoryFs();
    const calls: unknown[][] = [];
    const adapter = withMove(fs, async (...args: unknown[]) => {
      calls.push(args);
      if (args.length === 2) throw new Error("two-arg unsupported");
    });
    const staged = await adapter.writeDiagramStaged(diagram("d"));
    expect(staged).not.toBeNull();
    expect(await adapter.commitStagedDiagrams([staged!])).toBe(true);
    expect(calls.map((c) => c.length)).toEqual([2, 1]);
    expect(calls[1]).toEqual(["d.json"]);
  });

  it("copies and removes the temp file when neither move form works", async () => {
    const fs = createMemoryFs();
    const adapter = withMove(fs, async () => {
      throw new Error("no move");
    });
    const staged = await adapter.writeDiagramStaged(diagram("d"));
    expect(fs.hasFile("d.json.tmp")).toBe(true);
    expect(await adapter.commitStagedDiagrams([staged!])).toBe(true);
    expect(fs.hasFile("d.json")).toBe(true);
    expect(fs.hasFile("d.json.tmp")).toBe(false);
  });

  it("keeps what was committed and reports false when one staged diagram is broken", async () => {
    const { adapter, fs } = connected();
    const good = await adapter.writeDiagramStaged(diagram("good"));
    const result = await adapter.commitStagedDiagrams([
      { diagramId: "", tempSegments: ["x.tmp"], finalSegments: [] },
      { diagramId: "noTemp", tempSegments: [], finalSegments: [] },
      { diagramId: "ghost", tempSegments: ["ghost.json.tmp"], finalSegments: [] },
      good!,
    ]);
    expect(result).toBe(false);
    expect(fs.hasFile("good.json")).toBe(true);
  });

  it("rolls back staged files and tolerates one that is already gone", async () => {
    const { adapter, fs } = connected();
    const a = await adapter.writeDiagramStaged(diagram("a"));
    await adapter.rollbackStagedDiagrams([
      { diagramId: "zz", tempSegments: ["zz.json.tmp"], finalSegments: [] },
      a!,
    ]);
    expect(fs.hasFile("a.json.tmp")).toBe(false);
  });
});

describe("reading the workspace", () => {
  it("scans nested files, classifying valid, invalid and manifest files", async () => {
    const { adapter, fs } = connected();
    await adapter.writeDiagram(diagram("ok"));
    fs.seedTemp("broken.json", "{oops", 1);
    fs.seedTemp("wrong.json", JSON.stringify({ hello: "world" }), 1);
    await adapter.writeManifest({
      version: 1,
      createdAt: "x",
      updatedAt: "y",
      diagramIds: ["ok"],
      services: {},
      folders: {},
      activeDiagramId: "ok",
    });
    const scan = await adapter.scanWorkspace();
    expect(scan.valid.map((d) => d.id)).toEqual(["ok"]);
    expect(scan.invalid.map((i) => i.fileName).sort()).toEqual(["broken.json", "wrong.json"]);
    expect(scan.totalFilesScanned).toBe(4);
    expect(scan.manifest?.activeDiagramId).toBe("ok");
    expect(scan.manifestError).toBeNull();
  });

  it("falls back to another diagram when the manifest's active one is missing", async () => {
    const { adapter } = connected();
    await adapter.writeDiagram(diagram("only"));
    await adapter.writeManifest({
      version: 1,
      createdAt: "x",
      updatedAt: "stamp",
      diagramIds: ["only"],
      serviceCatalog: { legacy: { id: "legacy" } },
      folders: {},
      activeDiagramId: "deleted",
    } as never);
    const payload = await adapter.loadWorkspace();
    expect(payload?.activeDiagramId).toBe("only");
    expect(payload?.manifestUpdatedAt).toBe("stamp");
    // a pre-v14 manifest keeps its services under the old key
    expect(Object.keys(payload!.services)).toEqual(["legacy"]);
  });

  it("prefers a non-empty `services` over the legacy key, and keeps an empty one when both are empty", async () => {
    const { adapter } = connected();
    await adapter.writeManifest({
      version: 1,
      services: { now: {} },
      serviceCatalog: { old: {} },
    } as never);
    expect(Object.keys((await adapter.readManifest())!.services)).toEqual(["now"]);
    await adapter.writeManifest({ version: 1, services: {}, serviceCatalog: "bad" } as never);
    expect((await adapter.readManifest())!.services).toEqual({});
  });

  it("returns no manifest for a corrupt manifest file", async () => {
    const { adapter, fs } = connected();
    fs.seedTemp("structura-manifest.json", "{{{", 1);
    expect(await adapter.readManifest()).toBeNull();
  });

  it("removes only stale temp files, in nested folders too", async () => {
    const { adapter, fs } = connected();
    fs.seedTemp("old.json.tmp", "x", Date.now() - 10 * 60 * 1000);
    fs.seedTemp("fresh.json.tmp", "x", Date.now());
    expect(await adapter.cleanupOrphanedTempFiles()).toBe(1);
    expect(fs.hasFile("old.json.tmp")).toBe(false);
    expect(fs.hasFile("fresh.json.tmp")).toBe(true);
    expect(await adapter.cleanupOrphanedTempFiles(-1000)).toBe(1);
  });
});
