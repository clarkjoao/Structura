import { describe, expect, it } from "vitest";
import { fitWithin, rasterize } from "./image";

describe("fitWithin", () => {
  it("shrinks the longer side to the limit and keeps the proportions", () => {
    expect(fitWithin(4096, 1024, 1568)).toEqual({ width: 1568, height: 392 });
    expect(fitWithin(800, 3200, 640)).toEqual({ width: 160, height: 640 });
  });

  it("never enlarges", () => {
    expect(fitWithin(300, 200, 640)).toEqual({ width: 300, height: 200 });
  });

  it("never reaches zero", () => {
    expect(fitWithin(10000, 1, 100)).toEqual({ width: 100, height: 1 });
  });
});

describe("rasterize", () => {
  it("gives null where there is no canvas to draw on, and the caller keeps the original", async () => {
    expect(
      await rasterize({ mediaType: "image/png", data: "AAA" }, { max: 640, quality: 0.7 }),
    ).toBeNull();
  });
});
