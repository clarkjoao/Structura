import { afterEach, describe, expect, it, vi } from "vitest";
import { FileSystemAdapter } from "./FileSystemAdapter";
import { createMemoryFs } from "./__testing__/memoryFileSystem";

function pickFolder(handle: FileSystemDirectoryHandle): void {
  vi.stubGlobal("showDirectoryPicker", async () => handle);
  (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => handle;
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
});

describe("FileSystemAdapter.connect", () => {
  it("is not connected when the handle cannot be remembered", async () => {
    pickFolder(createMemoryFs().rootHandle);
    vi.stubGlobal("indexedDB", {
      open: () => {
        throw new DOMException("storage unavailable", "InvalidStateError");
      },
    });
    const adapter = new FileSystemAdapter();

    expect(await adapter.connect()).toBe(false);
    expect(adapter.isConnected).toBe(false);
  });

  it("keeps the earlier connection when a second attempt fails to save", async () => {
    const first = createMemoryFs().rootHandle;
    const adapter = new FileSystemAdapter();
    (adapter as unknown as { handle: FileSystemDirectoryHandle }).handle = first;
    pickFolder(createMemoryFs().rootHandle);
    vi.stubGlobal("indexedDB", {
      open: () => {
        throw new DOMException("storage unavailable", "InvalidStateError");
      },
    });

    expect(await adapter.connect()).toBe(false);
    expect((adapter as unknown as { handle: unknown }).handle).toBe(first);
  });
});
