import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyText } from "./copyText";

const setExec = (fn: unknown) =>
  Object.defineProperty(document, "execCommand", { value: fn, configurable: true });
const setClipboard = (value: unknown) =>
  Object.defineProperty(navigator, "clipboard", { value, configurable: true });

describe("copyText", () => {
  beforeEach(() => {
    setExec(undefined);
    setClipboard(undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it("copies nothing for empty text", async () => {
    const write = vi.fn();
    setClipboard({ writeText: write });
    expect(await copyText("")).toBe(false);
    expect(write).not.toHaveBeenCalled();
  });

  it("uses execCommand first and cleans up the textarea it adds", async () => {
    const exec = vi.fn(() => true);
    setExec(exec);
    const write = vi.fn();
    setClipboard({ writeText: write });
    expect(await copyText("hello")).toBe(true);
    expect(exec).toHaveBeenCalledWith("copy");
    expect(write).not.toHaveBeenCalled();
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("puts the text in the temporary textarea it copies from", async () => {
    let copied = "";
    setExec(() => {
      copied = document.querySelector("textarea")!.value;
      return true;
    });
    await copyText("the text");
    expect(copied).toBe("the text");
  });

  it("gives focus back to the element that had it", async () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    setExec(() => true);
    await copyText("x");
    expect(document.activeElement).toBe(input);
    input.remove();
  });

  it("falls back to the async clipboard when execCommand declines", async () => {
    setExec(() => false);
    const write = vi.fn(async () => undefined);
    setClipboard({ writeText: write });
    expect(await copyText("hi")).toBe(true);
    expect(write).toHaveBeenCalledWith("hi");
  });

  it("falls back to the async clipboard when execCommand throws", async () => {
    setExec(() => {
      throw new Error("blocked");
    });
    const write = vi.fn(async () => undefined);
    setClipboard({ writeText: write });
    expect(await copyText("hi")).toBe(true);
  });

  it("reports failure when the clipboard refuses", async () => {
    setExec(() => false);
    setClipboard({
      writeText: async () => {
        throw new Error("denied");
      },
    });
    expect(await copyText("hi")).toBe(false);
  });

  it("reports failure when nothing can copy", async () => {
    expect(await copyText("hi")).toBe(false);
  });
});
