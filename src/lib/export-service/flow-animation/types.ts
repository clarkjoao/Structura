/** One captured picture of the canvas: straight RGBA, no alpha worth keeping. */
export interface RasterFrame {
  width: number;
  height: number;
  /** `width * height * 4` bytes, row-major RGBA. */
  data: Uint8ClampedArray;
}

/**
 * What an animated-image format has to offer the exporter. The exporter only sequences frames, so
 * tests drive it with a fake and the real GIF writer stays out of the way of anything that needs a
 * canvas.
 */
export interface AnimationEncoder {
  addFrame(frame: RasterFrame, delayMs: number): void;
  finish(): Blob;
}
