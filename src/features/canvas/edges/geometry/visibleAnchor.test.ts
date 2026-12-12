import { describe, expect, it } from "vitest";
import { pickVisibleAnchor } from "./visibleAnchor";

/** A straight horizontal edge from x = 0 to x = 4000 at y = 100, a sample every 100. */
const LONG = Array.from({ length: 41 }, (_, i) => ({ x: i * 100, y: 100 }));
const MIDDLE = { x: 2000, y: 100 };
const VIEWPORT = { width: 1000, height: 600 };

describe("pickVisibleAnchor", () => {
  it("keeps the edge's own anchor when it is on screen", () => {
    expect(
      pickVisibleAnchor({
        samples: LONG,
        preferred: MIDDLE,
        transform: [-1500, 0, 1],
        viewport: VIEWPORT,
      }),
    ).toEqual(MIDDLE);
  });

  it("moves to the middle of the visible stretch when the anchor is off screen", () => {
    // The view shows flow x from 0 to 1000: the edge's middle (2000) is out of it.
    const anchor = pickVisibleAnchor({
      samples: LONG,
      preferred: MIDDLE,
      transform: [0, 0, 1],
      viewport: VIEWPORT,
    });
    expect(anchor.y).toBe(100);
    expect(anchor.x).toBeGreaterThan(400);
    expect(anchor.x).toBeLessThan(600);
  });

  it("follows the pan: the stretch on screen is a different one", () => {
    const anchor = pickVisibleAnchor({
      samples: LONG,
      preferred: MIDDLE,
      transform: [-3000, 0, 1],
      viewport: VIEWPORT,
    });
    expect(anchor.x).toBeGreaterThan(3400);
    expect(anchor.x).toBeLessThan(3600);
  });

  it("accounts for zoom", () => {
    // At 2x the view shows flow x from 0 to 500.
    const anchor = pickVisibleAnchor({
      samples: LONG,
      preferred: MIDDLE,
      transform: [0, 0, 2],
      viewport: VIEWPORT,
    });
    expect(anchor.x).toBeLessThan(500);
    expect(anchor.x).toBeGreaterThan(150);
  });

  it("lands on one visible stretch when the edge leaves and re-enters the view", () => {
    // A U shape: down to y = 2000 and back, so two stretches are on screen, one at each end.
    const u = [
      ...Array.from({ length: 10 }, (_, i) => ({ x: 0, y: i * 60 })),
      ...Array.from({ length: 20 }, (_, i) => ({ x: 0, y: 600 + i * 70 })),
      ...Array.from({ length: 20 }, (_, i) => ({ x: 800, y: 2000 - i * 70 })),
      ...Array.from({ length: 10 }, (_, i) => ({ x: 800, y: 600 - i * 60 })),
    ];
    const anchor = pickVisibleAnchor({
      samples: u,
      preferred: { x: 400, y: 2000 },
      transform: [0, 0, 1],
      viewport: VIEWPORT,
    });
    // One of the two stretches, not a point between them (which is off screen).
    expect([0, 800]).toContain(anchor.x);
    expect(anchor.y).toBeGreaterThanOrEqual(240);
    expect(anchor.y).toBeLessThanOrEqual(360);
  });

  it("keeps the anchor when no sample is on screen or none were measured", () => {
    expect(
      pickVisibleAnchor({
        samples: LONG,
        preferred: MIDDLE,
        transform: [-9000, 0, 1],
        viewport: VIEWPORT,
      }),
    ).toEqual(MIDDLE);
    expect(
      pickVisibleAnchor({
        samples: [],
        preferred: MIDDLE,
        transform: [0, 0, 1],
        viewport: VIEWPORT,
      }),
    ).toEqual(MIDDLE);
  });
});
