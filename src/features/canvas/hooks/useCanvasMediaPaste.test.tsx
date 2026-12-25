import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  importImageFilesToCanvas: vi.fn(async (_o: unknown): Promise<string[]> => []),
  importSvgMarkupToCanvas: vi.fn((_o: unknown): string | null => "svg1"),
  isImportableCanvasImageFile: vi.fn((f: File) => f.type.startsWith("image/")),
  rasterBlobToSvgMarkup: vi.fn(
    async (_blob: Blob, _type: string): Promise<string | null> => "<svg>wrapped</svg>",
  ),
  pasteKindText: vi.fn((_t: string) => false),
  pasteLanguageText: vi.fn((_t: string, _p: unknown) => false),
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
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

import { useCanvasMediaPaste } from "./useCanvasMediaPaste";

function setup() {
  return renderHook(() =>
    useCanvasMediaPaste({
      enabled: true,
      mediaPasteConsumedRef: { current: false },
      reactFlowInstance: { setNodes: vi.fn() } as never,
      reactFlowWrapperRef: { current: null },
      lastPointerScreenRef: { current: null },
      importDrawioResult: vi.fn(() => []),
      setSelectedNodeIds: vi.fn(),
    }),
  );
}

function pasteItem(type: string, file: File) {
  const event = new Event("paste", { bubbles: true, cancelable: true }) as ClipboardEvent;
  Object.defineProperty(event, "clipboardData", {
    value: {
      files: [],
      items: [{ kind: "file", type, getAsFile: () => file }],
      getData: () => "",
    },
  });
  document.body.dispatchEvent(event);
}

/** A screenshot some browsers hand over as an untyped blob under an image item. */
const untyped = () => new File(["x"], "blob", { type: "" });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

describe("useCanvasMediaPaste screenshot item", () => {
  it.each(["image/png", "image/jpeg"])(
    "gives the wrapper the clipboard item's %s type when the blob arrives untyped",
    async (type) => {
      const { unmount } = setup();
      pasteItem(type, untyped());
      await flush();
      expect(m.rasterBlobToSvgMarkup).toHaveBeenCalledWith(expect.any(File), type);
      unmount();
    },
  );
});
