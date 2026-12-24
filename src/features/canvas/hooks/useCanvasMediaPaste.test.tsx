import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  importImageFilesToCanvas: vi.fn(async (_o: unknown): Promise<string[]> => ["img1"]),
  importSvgMarkupToCanvas: vi.fn((_o: unknown): string | null => "svg1"),
  isImportableCanvasImageFile: vi.fn((f: File) => f.type.startsWith("image/")),
  rasterBlobToSvgMarkup: vi.fn(async (): Promise<string | null> => "<svg>wrapped</svg>"),
  pasteKindText: vi.fn((_t: string) => false),
  pasteLanguageText: vi.fn((_t: string, _p: unknown) => false),
  toastError: vi.fn(),
}));

vi.mock("../utils/importSvgToCanvas", () => ({
  importImageFilesToCanvas: m.importImageFilesToCanvas,
  importSvgMarkupToCanvas: m.importSvgMarkupToCanvas,
  isImportableCanvasImageFile: m.isImportableCanvasImageFile,
}));
vi.mock("../utils/wrapRasterAsSvg", () => ({ rasterBlobToSvgMarkup: m.rasterBlobToSvgMarkup }));
vi.mock("../chrome/kindTextCapture", () => ({ pasteKindText: m.pasteKindText }));
vi.mock("../chrome/languageTextPaste", () => ({ pasteLanguageText: m.pasteLanguageText }));
vi.mock("./keyboard/helpers", () => ({ getPasteFlowPosition: () => ({ x: 11, y: 22 }) }));
vi.mock("sonner", () => ({ toast: { error: m.toastError } }));

import { useCanvasMediaPaste } from "./useCanvasMediaPaste";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>';

function setup(enabled = true) {
  const consumed = { current: false };
  const setSelectedNodeIds = vi.fn();
  const setNodes = vi.fn();
  const importDrawioResult = vi.fn(() => []);
  const view = renderHook(() =>
    useCanvasMediaPaste({
      enabled,
      mediaPasteConsumedRef: consumed,
      reactFlowInstance: { setNodes } as never,
      reactFlowWrapperRef: { current: null },
      lastPointerScreenRef: { current: null },
      importDrawioResult,
      setSelectedNodeIds,
    }),
  );
  return { consumed, setSelectedNodeIds, setNodes, importDrawioResult, ...view };
}

interface PasteOptions {
  files?: File[];
  items?: Array<{ kind: string; type: string; file: File | null }>;
  text?: string;
  target?: EventTarget;
}

function paste({ files = [], items = [], text = "", target = document.body }: PasteOptions = {}) {
  const event = new Event("paste", { bubbles: true, cancelable: true }) as ClipboardEvent;
  Object.defineProperty(event, "clipboardData", {
    value: {
      files,
      items: items.map((i) => ({ kind: i.kind, type: i.type, getAsFile: () => i.file })),
      getData: (type: string) => (type === "text/plain" ? text : ""),
    },
  });
  const stop = vi.spyOn(event, "stopPropagation");
  target.dispatchEvent(event);
  return { event, stop };
}

const png = () => new File(["x"], "a.png", { type: "image/png" });
/** A screenshot some browsers hand over as an untyped blob under an image item. */
const untyped = () => new File(["x"], "blob", { type: "" });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

describe("useCanvasMediaPaste", () => {
  it("imports pasted image files at the paste point and selects what they made", async () => {
    const { consumed, setSelectedNodeIds, setNodes } = setup();
    const { event, stop } = paste({ files: [png()] });
    await flush();
    expect(event.defaultPrevented).toBe(true);
    expect(stop).toHaveBeenCalled();
    expect(consumed.current).toBe(true);
    expect(m.importImageFilesToCanvas).toHaveBeenCalledWith(
      expect.objectContaining({ origin: { x: 11, y: 22 }, files: [expect.any(File)] }),
    );
    expect(setSelectedNodeIds).toHaveBeenCalledWith(new Set(["img1"]));
    expect(setNodes).toHaveBeenCalledTimes(1);
    // The updater marks only the new ids as selected.
    const updater = setNodes.mock.calls[0]![0] as (
      nodes: Array<{ id: string }>,
    ) => Array<{ id: string; selected: boolean }>;
    expect(updater([{ id: "img1" }, { id: "other" }])).toEqual([
      { id: "img1", selected: true },
      { id: "other", selected: false },
    ]);
  });

  it("ignores files that are not importable images", () => {
    setup();
    const { event } = paste({ files: [new File(["x"], "a.txt", { type: "text/plain" })] });
    expect(event.defaultPrevented).toBe(false);
    expect(m.importImageFilesToCanvas).not.toHaveBeenCalled();
  });

  it("selects nothing when an import made nothing", async () => {
    m.importImageFilesToCanvas.mockResolvedValueOnce([]);
    const { setSelectedNodeIds, setNodes } = setup();
    paste({ files: [png()] });
    await flush();
    expect(setSelectedNodeIds).not.toHaveBeenCalled();
    expect(setNodes).not.toHaveBeenCalled();
  });

  it("takes a screenshot given as a clipboard item, wraps it as SVG and imports it", async () => {
    const { consumed, setSelectedNodeIds } = setup();
    const { event } = paste({ items: [{ kind: "file", type: "image/png", file: untyped() }] });
    await flush();
    expect(event.defaultPrevented).toBe(true);
    expect(consumed.current).toBe(true);
    expect(m.importSvgMarkupToCanvas).toHaveBeenCalledWith(
      expect.objectContaining({
        rawSvg: "<svg>wrapped</svg>",
        position: { x: 11, y: 22 },
        showBorder: false,
      }),
    );
    expect(setSelectedNodeIds).toHaveBeenCalledWith(new Set(["svg1"]));
  });

  it("tells the user when a screenshot is too large to wrap", async () => {
    m.rasterBlobToSvgMarkup.mockResolvedValueOnce(null);
    setup();
    paste({ items: [{ kind: "file", type: "image/jpeg", file: untyped() }] });
    await flush();
    expect(m.toastError).toHaveBeenCalledTimes(1);
    expect(m.importSvgMarkupToCanvas).not.toHaveBeenCalled();
  });

  it("skips clipboard items that are not images, are not files, or have no file", () => {
    setup();
    const { event } = paste({
      items: [
        { kind: "string", type: "text/plain", file: null },
        {
          kind: "file",
          type: "application/pdf",
          file: new File(["x"], "d.pdf", { type: "application/pdf" }),
        },
        { kind: "file", type: "image/png", file: null },
      ],
    });
    expect(event.defaultPrevented).toBe(false);
  });

  it("imports SVG markup pasted as text", () => {
    const { consumed, setSelectedNodeIds } = setup();
    const { event } = paste({ text: SVG });
    expect(event.defaultPrevented).toBe(true);
    expect(consumed.current).toBe(true);
    expect(m.importSvgMarkupToCanvas).toHaveBeenCalledWith(
      expect.objectContaining({ rawSvg: SVG, position: { x: 11, y: 22 } }),
    );
    expect(setSelectedNodeIds).toHaveBeenCalledWith(new Set(["svg1"]));
  });

  it("selects nothing when the SVG could not be imported", () => {
    m.importSvgMarkupToCanvas.mockReturnValueOnce(null);
    const { setSelectedNodeIds } = setup();
    paste({ text: SVG });
    expect(setSelectedNodeIds).not.toHaveBeenCalled();
  });

  it("lets a guided journey's text through its own reader and stops there", () => {
    m.pasteKindText.mockReturnValueOnce(true);
    const { consumed } = setup();
    const { event } = paste({ text: "swimlane-beta" });
    expect(event.defaultPrevented).toBe(true);
    expect(consumed.current).toBe(true);
    expect(m.pasteLanguageText).not.toHaveBeenCalled();
  });

  it("offers text to the language readers after the kind, at the paste point", () => {
    m.pasteLanguageText.mockReturnValueOnce(true);
    const { consumed } = setup();
    const { event } = paste({ text: "flowchart TD\n a-->b" });
    expect(m.pasteKindText).toHaveBeenCalled();
    expect(m.pasteLanguageText).toHaveBeenCalledWith("flowchart TD\n a-->b", { x: 11, y: 22 });
    expect(event.defaultPrevented).toBe(true);
    expect(consumed.current).toBe(true);
  });

  it("leaves ordinary text for the other paste handlers", () => {
    const { consumed } = setup();
    const { event } = paste({ text: "hello" });
    expect(event.defaultPrevented).toBe(false);
    expect(consumed.current).toBe(false);
  });

  it("does not take a paste made into a text field", () => {
    setup();
    const input = document.createElement("input");
    document.body.appendChild(input);
    const { event } = paste({ files: [png()], target: input });
    expect(event.defaultPrevented).toBe(false);
    expect(m.importImageFilesToCanvas).not.toHaveBeenCalled();
    input.remove();
  });

  it("does nothing while disabled, and stops listening when unmounted", () => {
    setup(false);
    expect(paste({ files: [png()] }).event.defaultPrevented).toBe(false);

    const { unmount } = setup(true);
    unmount();
    expect(paste({ files: [png()] }).event.defaultPrevented).toBe(false);
  });
});
