import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  readDrawioFromClipboard,
  readRasterImageBlobFromClipboard,
  readStructuraClipboard,
  readSvgFromClipboard,
  writeDrawioToClipboard,
} from "./clipboard";

class FakeItem {
  constructor(private readonly blobs: Record<string, Blob>) {}
  get types(): string[] {
    return Object.keys(this.blobs);
  }
  async getType(type: string): Promise<Blob> {
    return this.blobs[type]!;
  }
}

const text = (value: string, type = "text/plain") => new Blob([value], { type });
const MODEL = '<mxGraphModel><root><mxCell id="1"/></root></mxGraphModel>';

function stub(clipboard: Record<string, unknown> | undefined, itemClass: unknown = FakeItem) {
  vi.stubGlobal("ClipboardItem", itemClass);
  vi.stubGlobal("navigator", { ...navigator, clipboard });
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("readDrawioFromClipboard", () => {
  it("returns draw.io XML found in a plain-text item", async () => {
    stub({ read: async () => [new FakeItem({ "text/plain": text(MODEL) })] });
    expect(await readDrawioFromClipboard()).toBe(MODEL);
  });

  it("accepts a whole mxfile too", async () => {
    stub({ read: async () => [new FakeItem({ "text/plain": text("<mxfile></mxfile>") })] });
    expect(await readDrawioFromClipboard()).toBe("<mxfile></mxfile>");
  });

  it("unescapes the model draw.io itself puts in a text/html item", async () => {
    const escaped = "&lt;mxGraphModel a=&quot;1&quot;&gt;&amp;&lt;/mxGraphModel&gt;";
    stub({
      read: async () => [new FakeItem({ "text/html": text(`<div>${escaped}</div>`, "text/html") })],
    });
    expect(await readDrawioFromClipboard()).toBe('<mxGraphModel a="1">&</mxGraphModel>');
  });

  it("skips items that hold no draw.io and keeps looking", async () => {
    stub({
      read: async () => [
        new FakeItem({ "text/plain": text("just words") }),
        new FakeItem({ "text/html": text("<p>no model</p>", "text/html") }),
        new FakeItem({ "text/plain": text(MODEL) }),
      ],
    });
    expect(await readDrawioFromClipboard()).toBe(MODEL);
  });

  it("falls back to readText when the rich read finds nothing", async () => {
    stub({ read: async () => [], readText: async () => MODEL });
    expect(await readDrawioFromClipboard()).toBe(MODEL);
  });

  it("uses readText alone when the browser has no rich read", async () => {
    stub({ readText: async () => MODEL });
    expect(await readDrawioFromClipboard()).toBe(MODEL);
  });

  it("returns null for text that is not draw.io", async () => {
    stub({ readText: async () => "hello" });
    expect(await readDrawioFromClipboard()).toBeNull();
  });

  it("returns null, without throwing, when the clipboard is denied", async () => {
    stub({
      read: async () => {
        throw new DOMException("denied", "NotAllowedError");
      },
    });
    expect(await readDrawioFromClipboard()).toBeNull();
  });
});

describe("readRasterImageBlobFromClipboard", () => {
  it("returns the first PNG or JPEG blob", async () => {
    const png = new Blob(["png"], { type: "image/png" });
    stub({
      read: async () => [
        new FakeItem({ "text/plain": text("x") }),
        new FakeItem({ "image/png": png }),
      ],
    });
    expect(await readRasterImageBlobFromClipboard()).toBe(png);
  });

  it("prefers PNG over JPEG within one item", async () => {
    const png = new Blob(["png"], { type: "image/png" });
    const jpg = new Blob(["jpg"], { type: "image/jpeg" });
    stub({ read: async () => [new FakeItem({ "image/jpeg": jpg, "image/png": png })] });
    expect(await readRasterImageBlobFromClipboard()).toBe(png);
  });

  it("returns null when there is no image, no rich read, or the read fails", async () => {
    stub({ read: async () => [new FakeItem({ "text/plain": text("x") })] });
    expect(await readRasterImageBlobFromClipboard()).toBeNull();
    stub({});
    expect(await readRasterImageBlobFromClipboard()).toBeNull();
    stub({
      read: async () => {
        throw new Error("denied");
      },
    });
    expect(await readRasterImageBlobFromClipboard()).toBeNull();
  });
});

describe("readStructuraClipboard failures", () => {
  it("returns null without a rich read", async () => {
    stub({});
    expect(await readStructuraClipboard()).toBeNull();
  });

  it("returns null for a payload that is not JSON", async () => {
    const type = "web application/x-structura-clipboard+json";
    stub({ read: async () => [new FakeItem({ [type]: text("{broken") })] });
    expect(await readStructuraClipboard()).toBeNull();
  });
});

describe("readSvgFromClipboard fallbacks", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>';

  it("finds SVG in a text/plain item", async () => {
    stub({ read: async () => [new FakeItem({ "text/plain": text(svg) })] });
    expect(await readSvgFromClipboard()).toBe(svg);
  });

  it("returns null, without throwing, when reading is denied", async () => {
    stub({
      read: async () => {
        throw new Error("denied");
      },
    });
    expect(await readSvgFromClipboard()).toBeNull();
  });
});

describe("writeDrawioToClipboard fallbacks", () => {
  const xml = `<mxfile><diagram>${MODEL}</diagram></mxfile>`;

  it("writes only the graph model as text when rich writes are unavailable", async () => {
    const writeText = vi.fn(async () => undefined);
    stub({ writeText }, undefined);
    await writeDrawioToClipboard(xml);
    expect(writeText).toHaveBeenCalledWith(MODEL);
  });

  it("falls back to text when the rich write is rejected", async () => {
    const writeText = vi.fn(async () => undefined);
    stub(
      {
        write: async () => {
          throw new Error("blocked");
        },
        writeText,
      },
      FakeItem,
    );
    await writeDrawioToClipboard(xml);
    expect(writeText).toHaveBeenCalledWith(MODEL);
  });

  it("does not throw when even the text write fails", async () => {
    stub(
      {
        writeText: async () => {
          throw new Error("blocked");
        },
      },
      undefined,
    );
    await expect(writeDrawioToClipboard(xml)).resolves.toBeUndefined();
  });
});
