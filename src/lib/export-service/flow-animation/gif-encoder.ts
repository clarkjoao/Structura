import type { AnimationEncoder, RasterFrame } from "./types";

const MIN_CODE_SIZE = 8;
const MAX_CODES = 4096;

/** Variable-width LZW as GIF writes it. Exported so the round trip can be tested on its own. */
export function lzwEncode(indices: Uint8Array): Uint8Array {
  const clear = 1 << MIN_CODE_SIZE;
  const eoi = clear + 1;
  const out: number[] = [];
  let acc = 0;
  let accBits = 0;
  const emit = (code: number, size: number) => {
    acc |= code << accBits;
    accBits += size;
    while (accBits >= 8) {
      out.push(acc & 255);
      acc >>>= 8;
      accBits -= 8;
    }
  };

  let size = MIN_CODE_SIZE + 1;
  let next = eoi + 1;
  const dict = new Map<number, number>();
  emit(clear, size);
  if (indices.length > 0) {
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const byte = indices[i];
      const key = (prefix << 8) | byte;
      const found = dict.get(key);
      if (found !== undefined) {
        prefix = found;
        continue;
      }
      emit(prefix, size);
      dict.set(key, next);
      if (next === 1 << size && size < 12) size++;
      next++;
      if (next >= MAX_CODES) {
        emit(clear, size);
        dict.clear();
        size = MIN_CODE_SIZE + 1;
        next = eoi + 1;
      }
      prefix = byte;
    }
    emit(prefix, size);
  }
  emit(eoi, size);
  if (accBits > 0) out.push(acc & 255);
  return Uint8Array.from(out);
}

interface Quantized {
  /** 256 RGB entries. */
  palette: Uint8Array;
  indices: Uint8Array;
}

const binOf = (r: number, g: number, b: number) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

/**
 * Reduces a frame to 256 colours: the 256 most used 5-bit colours become the palette (averaged),
 * and every other pixel takes the nearest of them. Diagrams are flat colour and text, so this is
 * close to exact for them and needs no dithering.
 */
export function quantize(frame: RasterFrame): Quantized {
  const { data } = frame;
  const pixels = frame.width * frame.height;
  const count = new Uint32Array(32768);
  const sum = new Float64Array(32768 * 3);
  for (let p = 0; p < pixels; p++) {
    const o = p * 4;
    const bin = binOf(data[o], data[o + 1], data[o + 2]);
    count[bin]++;
    sum[bin * 3] += data[o];
    sum[bin * 3 + 1] += data[o + 1];
    sum[bin * 3 + 2] += data[o + 2];
  }

  const used: number[] = [];
  for (let bin = 0; bin < 32768; bin++) if (count[bin] > 0) used.push(bin);
  used.sort((a, b) => count[b] - count[a]);
  const chosen = used.slice(0, 256);

  const palette = new Uint8Array(256 * 3);
  const slotOfBin = new Int16Array(32768).fill(-1);
  chosen.forEach((bin, slot) => {
    slotOfBin[bin] = slot;
    for (let c = 0; c < 3; c++) palette[slot * 3 + c] = Math.round(sum[bin * 3 + c] / count[bin]);
  });

  const nearest = (bin: number): number => {
    const r = sum[bin * 3] / count[bin];
    const g = sum[bin * 3 + 1] / count[bin];
    const b = sum[bin * 3 + 2] / count[bin];
    let best = 0;
    let bestDist = Infinity;
    for (let slot = 0; slot < chosen.length; slot++) {
      const dr = palette[slot * 3] - r;
      const dg = palette[slot * 3 + 1] - g;
      const db = palette[slot * 3 + 2] - b;
      const dist = dr * dr + dg * dg + db * db;
      if (dist < bestDist) {
        bestDist = dist;
        best = slot;
      }
    }
    return best;
  };

  const indices = new Uint8Array(pixels);
  for (let p = 0; p < pixels; p++) {
    const o = p * 4;
    const bin = binOf(data[o], data[o + 1], data[o + 2]);
    let slot = slotOfBin[bin];
    if (slot < 0) {
      slot = nearest(bin);
      slotOfBin[bin] = slot;
    }
    indices[p] = slot;
  }
  return { palette, indices };
}

const word = (value: number): number[] => [value & 255, value >> 8];

/**
 * A GIF89a writer: every frame its own 256-colour table, looping forever. Frames must all share
 * the first one's size. No dependency and no canvas: it takes RGBA bytes.
 */
export class GifEncoder implements AnimationEncoder {
  private bytes: number[] = [];
  private width = 0;
  private height = 0;

  addFrame(frame: RasterFrame, delayMs: number): void {
    if (this.bytes.length === 0) this.writeHeader(frame.width, frame.height);
    else if (frame.width !== this.width || frame.height !== this.height) {
      throw new Error("All frames of a GIF must have the same size");
    }
    const { palette, indices } = quantize(frame);
    const centiseconds = Math.min(65535, Math.max(2, Math.round(delayMs / 10)));
    // Graphic control extension: leave the frame in place (frames are opaque and full size).
    this.bytes.push(0x21, 0xf9, 4, 0x04, ...word(centiseconds), 0, 0);
    // Image descriptor with a 256-entry local colour table.
    this.bytes.push(0x2c, 0, 0, 0, 0, ...word(frame.width), ...word(frame.height), 0x87);
    for (const value of palette) this.bytes.push(value);
    this.bytes.push(MIN_CODE_SIZE);
    const packed = lzwEncode(indices);
    for (let i = 0; i < packed.length; i += 255) {
      const chunk = packed.subarray(i, i + 255);
      this.bytes.push(chunk.length);
      for (const value of chunk) this.bytes.push(value);
    }
    this.bytes.push(0);
  }

  finish(): Blob {
    if (this.bytes.length === 0) throw new Error("A GIF needs at least one frame");
    this.bytes.push(0x3b);
    const blob = new Blob([Uint8Array.from(this.bytes)], { type: "image/gif" });
    this.bytes = [];
    return blob;
  }

  private writeHeader(width: number, height: number): void {
    this.width = width;
    this.height = height;
    for (const ch of "GIF89a") this.bytes.push(ch.charCodeAt(0));
    this.bytes.push(...word(width), ...word(height), 0, 0, 0);
    // Netscape loop extension: repeat forever.
    this.bytes.push(0x21, 0xff, 11);
    for (const ch of "NETSCAPE2.0") this.bytes.push(ch.charCodeAt(0));
    this.bytes.push(3, 1, 0, 0, 0);
  }
}
