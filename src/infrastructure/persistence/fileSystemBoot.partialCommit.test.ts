import { beforeEach, describe, expect, it, vi } from "vitest";

const adapter = vi.hoisted(() => ({
  isConnected: true,
  folderName: "ws",
  setFolders: vi.fn(),
  writeDiagramStaged: vi.fn(async (diagram: { id: string }) => ({ id: diagram.id })),
  rollbackStagedDiagrams: vi.fn(async () => undefined),
  writeManifestWithRetry: vi.fn(async () => true),
  commitStagedDiagrams: vi.fn(async () => true),
}));
const toastError = vi.hoisted(() => vi.fn());

vi.mock("./FileSystemAdapter", () => ({ fileSystemAdapter: adapter }));
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn(), info: vi.fn() } }));

import "@/features/elements/bootstrap";
import { useDiagramStore } from "@/features/diagram";
import { flushWorkspaceToConnectedFolder } from "./fileSystemBoot";
import { useFolderSyncStatusStore } from "./folderSyncStatus.store";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  useFolderSyncStatusStore.setState({ status: "connected", lastWrite: "unknown" });
  useDiagramStore.getState().addDiagram(`Partial ${Math.random()}`, "context");
});

describe("flushWorkspaceToConnectedFolder partial commit", () => {
  it("keeps recording the write as done, but tells the user some diagrams are not final", async () => {
    adapter.commitStagedDiagrams.mockResolvedValueOnce(false);

    const ok = await flushWorkspaceToConnectedFolder(useDiagramStore.getState());

    expect(ok).toBe(true);
    expect(adapter.rollbackStagedDiagrams).not.toHaveBeenCalled();
    expect(useFolderSyncStatusStore.getState().lastWrite).toBe("ok");
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastError.mock.calls[0]![0]).toMatch(/commit|finaliz|retry|tentar|salv/i);
  });

  it("stays silent when every diagram committed", async () => {
    await flushWorkspaceToConnectedFolder(useDiagramStore.getState());
    expect(toastError).not.toHaveBeenCalled();
  });
});
