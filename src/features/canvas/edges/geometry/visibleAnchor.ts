import type { Point } from "@/features/diagram";

/** How many points along an edge's path are looked at: enough for a long edge, cheap per pan. */
const MAX_SAMPLES = 160;
/** Samples are never closer than this, in flow units, so a short edge is not oversampled. */
const MIN_STEP = 6;

/**
 * Points along an SVG path, in the path's own (flow) coordinates, from its start to its end. The
 * browser measures the path; where it cannot (a test DOM), nothing is returned and the caller
 * keeps the anchor it had.
 */
export function samplePath(d: string): Point[] {
  if (typeof document === "undefined" || !d) return [];
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", d);
  if (typeof path.getTotalLength !== "function" || typeof path.getPointAtLength !== "function") {
    return [];
  }
  let length: number;
  try {
    length = path.getTotalLength();
  } catch {
    return [];
  }
  if (!Number.isFinite(length) || length <= 0) return [];
  const count = Math.min(MAX_SAMPLES, Math.max(2, Math.ceil(length / MIN_STEP)));
  const samples: Point[] = [];
  for (let i = 0; i <= count; i++) {
    const at = path.getPointAtLength((length * i) / count);
    samples.push({ x: at.x, y: at.y });
  }
  return samples;
}

interface PickOptions {
  /** Points along the edge, in flow coordinates, in order. */
  samples: readonly Point[];
  /** The edge's own anchor (its label point, usually its middle). */
  preferred: Point;
  /** React Flow's `[x, y, zoom]`. */
  transform: readonly [number, number, number];
  /** The canvas, in screen pixels. */
  viewport: { width: number; height: number };
  /** How far inside the canvas a point must be to count as in view, in screen pixels. */
  inset?: number;
}

const DEFAULT_INSET = 24;

/**
 * Where an edge's toolbar belongs so the reader can see it, and as central on the edge as the
 * view allows.
 *
 * The edge's own anchor when it is on screen, so nothing changes for an edge that fits. When it
 * is not (a long edge, zoomed in), the middle of the stretch of the edge that is on screen —
 * the stretch nearest the anchor, if several — so the toolbar sits on the part the reader is
 * looking at instead of at the canvas border pointing at nothing.
 */
export function pickVisibleAnchor({
  samples,
  preferred,
  transform: [tx, ty, zoom],
  viewport,
  inset = DEFAULT_INSET,
}: PickOptions): Point {
  const visible = (p: Point) => {
    const x = p.x * zoom + tx;
    const y = p.y * zoom + ty;
    return x >= inset && x <= viewport.width - inset && y >= inset && y <= viewport.height - inset;
  };
  if (visible(preferred) || samples.length === 0) return preferred;

  // Runs of consecutive on-screen samples; the run holding the sample nearest the anchor wins.
  interface Run {
    from: number;
    to: number;
    distance: number;
  }
  const runs: Run[] = [];
  let open: Run | null = null;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i]!;
    if (!visible(p)) {
      open = null;
      continue;
    }
    const distance = (p.x - preferred.x) ** 2 + (p.y - preferred.y) ** 2;
    if (open) {
      open.to = i;
      open.distance = Math.min(open.distance, distance);
    } else {
      open = { from: i, to: i, distance };
      runs.push(open);
    }
  }
  const nearest = runs.reduce<Run | null>(
    (best, run) => (best === null || run.distance < best.distance ? run : best),
    null,
  );
  if (!nearest) return preferred;
  return samples[Math.round((nearest.from + nearest.to) / 2)] ?? preferred;
}
