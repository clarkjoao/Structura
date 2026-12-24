import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStructuraFile } from "./useStructuraFile";

const diagram = (id: string) => ({ id, name: id, snapshot: { components: {}, connections: {} } });

function fileHandle(initial: string, modified = 1) {
  const current = { text: initial, modified };
  const handle = {
    getFile: vi.fn(async () => ({
      lastModified: current.modified,
      text: async () => current.text,
    })),
  };
  return { handle: handle as unknown as FileSystemFileHandle, current, getFile: handle.getFile };
}

const w = window as unknown as Record<string, unknown>;

beforeEach(() => {
  delete w.showOpenFilePicker;
  delete w.FileSystemObserver;
});
afterEach(() => {
  delete w.showOpenFilePicker;
  delete w.FileSystemObserver;
  vi.useRealTimers();
});

describe("useStructuraFile", () => {
  it("reports whether the browser can pick files", () => {
    expect(renderHook(() => useStructuraFile()).result.current.supported).toBe(false);
    w.showOpenFilePicker = vi.fn();
    expect(renderHook(() => useStructuraFile()).result.current.supported).toBe(true);
  });

  it("starts idle and does nothing when picking is unsupported", async () => {
    const { result } = renderHook(() => useStructuraFile());
    expect(result.current.state).toEqual({ status: "idle" });
    await act(async () => result.current.pick());
    expect(result.current.state).toEqual({ status: "idle" });
  });

  it("stays idle when the reader closes the picker", async () => {
    w.showOpenFilePicker = vi.fn(async () => {
      throw new DOMException("closed", "AbortError");
    });
    const { result } = renderHook(() => useStructuraFile());
    await act(async () => result.current.pick());
    expect(result.current.state).toEqual({ status: "idle" });
  });

  it("asks for one JSON file and reads a bare diagram", async () => {
    const file = fileHandle(JSON.stringify(diagram("d1")), 5);
    const picker = vi.fn(async () => [file.handle]);
    w.showOpenFilePicker = picker;
    const { result } = renderHook(() => useStructuraFile());
    await act(async () => result.current.pick());
    expect(picker).toHaveBeenCalledWith(expect.objectContaining({ multiple: false }));
    expect(result.current.state).toMatchObject({ status: "ready", readAt: 5 });
    expect((result.current.state as { diagram: { id: string } }).diagram.id).toBe("d1");
  });

  it("takes the active diagram out of a persisted workspace", async () => {
    const workspace = {
      state: { activeDiagramId: "b", diagrams: { a: diagram("a"), b: diagram("b") } },
    };
    w.showOpenFilePicker = vi.fn(async () => [fileHandle(JSON.stringify(workspace)).handle]);
    const { result } = renderHook(() => useStructuraFile());
    await act(async () => result.current.pick());
    expect((result.current.state as { diagram: { id: string } }).diagram.id).toBe("b");
  });

  it("takes the first diagram when the active one is missing, in an unwrapped workspace", async () => {
    const workspace = { activeDiagramId: "gone", diagrams: { a: diagram("a") } };
    w.showOpenFilePicker = vi.fn(async () => [fileHandle(JSON.stringify(workspace)).handle]);
    const { result } = renderHook(() => useStructuraFile());
    await act(async () => result.current.pick());
    expect((result.current.state as { diagram: { id: string } }).diagram.id).toBe("a");
  });

  it.each([
    ["not JSON", "{oops"],
    ["a JSON scalar", "42"],
    ["null", "null"],
    ["an object with no diagrams", '{"hello":"world"}'],
    ["a workspace with no diagrams in it", '{"state":{"diagrams":{}}}'],
  ])("reports an invalid file for %s", async (_name, content) => {
    w.showOpenFilePicker = vi.fn(async () => [fileHandle(content).handle]);
    const { result } = renderHook(() => useStructuraFile());
    await act(async () => result.current.pick());
    expect(result.current.state).toEqual({ status: "error", message: "invalid-file" });
  });

  it("polls the file and re-reads it only when its modification time changes", async () => {
    vi.useFakeTimers();
    const file = fileHandle(JSON.stringify(diagram("v1")), 1);
    w.showOpenFilePicker = vi.fn(async () => [file.handle]);
    const { result } = renderHook(() => useStructuraFile());
    await act(async () => result.current.pick());
    expect((result.current.state as { diagram: { id: string } }).diagram.id).toBe("v1");

    // Unchanged: polled, not re-read.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(result.current.state).toMatchObject({ status: "ready", readAt: 1 });

    file.current.text = JSON.stringify(diagram("v2"));
    file.current.modified = 2;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(result.current.state).toMatchObject({ status: "ready", readAt: 2 });
    expect((result.current.state as { diagram: { id: string } }).diagram.id).toBe("v2");
  });

  it("stops polling when the hook unmounts", async () => {
    vi.useFakeTimers();
    const file = fileHandle(JSON.stringify(diagram("v1")));
    w.showOpenFilePicker = vi.fn(async () => [file.handle]);
    const { result, unmount } = renderHook(() => useStructuraFile());
    await act(async () => result.current.pick());
    unmount();
    file.getFile.mockClear();
    await vi.advanceTimersByTimeAsync(2000);
    expect(file.getFile).not.toHaveBeenCalled();
  });

  it("watches with a FileSystemObserver where the browser has one, and disconnects it", async () => {
    const observe = vi.fn(async () => undefined);
    const disconnect = vi.fn();
    let notify: () => void = () => {};
    w.FileSystemObserver = class {
      constructor(callback: () => void) {
        notify = callback;
      }
      observe = observe;
      disconnect = disconnect;
    };
    const file = fileHandle(JSON.stringify(diagram("v1")), 1);
    w.showOpenFilePicker = vi.fn(async () => [file.handle]);
    const { result, unmount } = renderHook(() => useStructuraFile());
    await act(async () => result.current.pick());
    expect(observe).toHaveBeenCalledWith(file.handle);

    file.current.text = JSON.stringify(diagram("v2"));
    file.current.modified = 9;
    await act(async () => {
      notify();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect((result.current.state as { diagram: { id: string } }).diagram.id).toBe("v2");

    unmount();
    expect(disconnect).toHaveBeenCalled();
  });
});
