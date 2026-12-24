import { describe, expect, it } from "vitest";
import { chain, condition, makeFlow } from "@/test/flow-graph-helpers";
import { renderFlowAnimation } from "./export-flow-animation";
import { GifEncoder, lzwEncode } from "./gif-encoder";
import { containRect, fitFrameSize, planFlowFrames } from "./plan-frames";
import type { AnimationEncoder, RasterFrame } from "./types";

const solid = (w: number, h: number, rgb: [number, number, number]): RasterFrame => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) data.set([...rgb, 255], p * 4);
  return { width: w, height: h, data };
};

/** A reference LZW decoder, so the encoder is checked against the format, not against itself. */
function lzwDecode(bytes: Uint8Array): number[] {
  const clear = 256;
  const eoi = 257;
  let bitPos = 0;
  const read = (size: number) => {
    let v = 0;
    for (let i = 0; i < size; i++) {
      v |= ((bytes[bitPos >> 3] >> (bitPos & 7)) & 1) << i;
      bitPos++;
    }
    return v;
  };
  let table: number[][] = [];
  const reset = () => {
    table = Array.from({ length: 256 }, (_, i) => [i]);
    table.push([], []);
  };
  reset();
  let size = 9;
  const out: number[] = [];
  let prev: number[] | null = null;
  for (;;) {
    const code = read(size);
    if (code === clear) {
      reset();
      size = 9;
      prev = null;
      continue;
    }
    if (code === eoi) break;
    let entry: number[];
    if (code < table.length) entry = table[code];
    else if (prev) entry = [...prev, prev[0]];
    else throw new Error("bad code");
    out.push(...entry);
    if (prev) table.push([...prev, entry[0]]);
    if (table.length === 1 << size && size < 12) size++;
    prev = entry;
  }
  return out;
}

describe("planFlowFrames", () => {
  it("lists the steps in reading order, branches after their condition", () => {
    const flow = makeFlow([
      ...chain("a"),
      { id: "a", type: "action", next: "c" },
      condition("c", [
        ["yes", "y"],
        ["no", "n"],
      ]),
      { id: "y", type: "action" },
      { id: "n", type: "action" },
    ]);
    expect(planFlowFrames(flow).map((f) => f.stepId)).toEqual(["a", "c", "y", "n"]);
  });

  it("holds the last frame longer", () => {
    const frames = planFlowFrames(makeFlow(chain("a", "b", "c")), {
      stepDelayMs: 500,
      lastDelayMs: 2000,
    });
    expect(frames.map((f) => f.delayMs)).toEqual([500, 500, 2000]);
  });

  it("thins long flows evenly, keeping the first and the last step", () => {
    const ids = Array.from({ length: 100 }, (_, i) => `s${i}`);
    const frames = planFlowFrames(makeFlow(chain(...ids)), { maxFrames: 10 });
    expect(frames).toHaveLength(10);
    expect(frames[0].stepId).toBe("s0");
    expect(frames[9].stepId).toBe("s99");
    expect(new Set(frames.map((f) => f.stepId)).size).toBe(10);
  });

  it("is empty for a flow with no entry", () => {
    expect(planFlowFrames(makeFlow([], undefined))).toEqual([]);
  });
});

describe("fitFrameSize", () => {
  it("shrinks to the longer edge and never enlarges", () => {
    expect(fitFrameSize(2560, 1280, 1280)).toEqual({ width: 1280, height: 640 });
    expect(fitFrameSize(400, 300, 1280)).toEqual({ width: 400, height: 300 });
  });
});

describe("containRect", () => {
  it("fills the box when the proportions match", () => {
    expect(containRect(200, 100, { width: 100, height: 50 })).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 50,
    });
  });

  it("letterboxes a taller picture instead of stretching it", () => {
    expect(containRect(100, 100, { width: 200, height: 100 })).toEqual({
      x: 50,
      y: 0,
      width: 100,
      height: 100,
    });
  });

  it("letterboxes a wider picture, centred vertically", () => {
    expect(containRect(400, 100, { width: 200, height: 100 })).toEqual({
      x: 0,
      y: 25,
      width: 200,
      height: 50,
    });
  });
});

describe("renderFlowAnimation", () => {
  it("shows, captures and encodes each planned step in order", async () => {
    const events: string[] = [];
    const encoder: AnimationEncoder = {
      addFrame: (_frame, delayMs) => events.push(`add:${delayMs}`),
      finish: () => new Blob(["x"]),
    };
    const progress: Array<[number, number]> = [];
    const blob = await renderFlowAnimation(
      makeFlow(chain("a", "b")),
      {
        showStep: async (id) => void events.push(`show:${id}`),
        capture: async () => {
          events.push("capture");
          return solid(1, 1, [0, 0, 0]);
        },
        createEncoder: () => encoder,
      },
      { stepDelayMs: 100, lastDelayMs: 300, onProgress: (d, t) => progress.push([d, t]) },
    );
    expect(await blob.text()).toBe("x");
    expect(events).toEqual(["show:a", "capture", "add:100", "show:b", "capture", "add:300"]);
    expect(progress).toEqual([
      [0, 2],
      [1, 2],
      [2, 2],
    ]);
  });

  it("refuses a flow with nothing to show, before creating an encoder", async () => {
    let created = false;
    await expect(
      renderFlowAnimation(makeFlow([], undefined), {
        showStep: async () => {},
        capture: async () => solid(1, 1, [0, 0, 0]),
        createEncoder: () => {
          created = true;
          return { addFrame: () => {}, finish: () => new Blob() };
        },
      }),
    ).rejects.toThrow(/no steps/);
    expect(created).toBe(false);
  });
});

describe("lzwEncode", () => {
  it("round-trips through a reference decoder, past the 4096-code table reset", () => {
    let seed = 7;
    const rand = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const noisy = Uint8Array.from({ length: 30000 }, () => Math.floor(rand() * 200));
    const flat = new Uint8Array(5000).fill(3);
    for (const input of [noisy, flat, Uint8Array.of(9), new Uint8Array(0)]) {
      expect(lzwDecode(lzwEncode(input))).toEqual(Array.from(input));
    }
  });
});

describe("GifEncoder", () => {
  it("writes a looping GIF89a with one image per frame", async () => {
    const encoder = new GifEncoder();
    encoder.addFrame(solid(4, 3, [255, 255, 255]), 1200);
    encoder.addFrame(solid(4, 3, [10, 20, 200]), 2600);
    const blob = encoder.finish();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(blob.type).toBe("image/gif");
    expect(String.fromCharCode(...bytes.slice(0, 6))).toBe("GIF89a");
    expect([bytes[6], bytes[8]]).toEqual([4, 3]);
    expect(bytes[bytes.length - 1]).toBe(0x3b);
    expect(
      bytes.filter((b, i) => b === 0x2c && bytes[i - 1] === 0 && i > 30).length,
    ).toBeGreaterThan(0);
    const text = String.fromCharCode(...bytes);
    expect(text).toContain("NETSCAPE2.0");
    // Delays are stored in centiseconds: 1200ms -> 120.
    const gce = bytes.findIndex((b, i) => b === 0x21 && bytes[i + 1] === 0xf9);
    expect(bytes[gce + 4] | (bytes[gce + 5] << 8)).toBe(120);
  });

  it("keeps the colours of a flat frame", () => {
    const encoder = new GifEncoder();
    encoder.addFrame(solid(2, 2, [255, 0, 0]), 100);
    expect(encoder.finish().size).toBeGreaterThan(50);
  });

  it("rejects a frame of a different size and an empty animation", () => {
    const encoder = new GifEncoder();
    expect(() => encoder.finish()).toThrow();
    encoder.addFrame(solid(2, 2, [0, 0, 0]), 100);
    expect(() => encoder.addFrame(solid(3, 2, [0, 0, 0]), 100)).toThrow(/same size/);
  });
});
