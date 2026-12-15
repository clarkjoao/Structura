import { exportError } from "./export-error";
import type { Diagram } from "@/features/diagram";
import type { ReactFlowInstance } from "@xyflow/react";
import { toBlob } from "html-to-image";
import {
  computeFullBounds,
  fullDiagramFrame,
  fullFrameCaptureOptions,
  viewportElement,
  withEdgeLabelsAtDiagramScale,
} from "./export-full-framing";
import { kindOverlayFor } from "@/features/diagram-kinds/overlay";

export type ExportFraming = "viewport" | "full";

const MIN_WIDTH = 800;
const MIN_HEIGHT = 600;
const MAX_PHYSICAL_PX = 4096;

/**
 * Export the current React Flow pane as a PNG Blob.
 *
 * Uses html-to-image's `toBlob` which rasterizes the DOM directly to a canvas
 * and returns a Blob, avoiding the intermediate SVG step that loses foreignObject
 * content in the browser's image renderer.
 *
 * Quality settings:
 * - Always uses devicePixelRatio for sharp output on Retina/HiDPI screens.
 * - Full-diagram mode draws the whole diagram at its natural size, capped so physical pixels stay
 *   under 4096px, whatever the user's pan and zoom.
 * - Viewport mode captures at native resolution with a minimum of 800×600.
 */
export async function exportPng(
  diagram: Diagram,
  framing: ExportFraming,
  reactFlowInstance: ReactFlowInstance,
): Promise<Blob> {
  const pane = document.querySelector(".react-flow__pane") as HTMLElement | null;
  if (!pane) throw new Error("React Flow pane not found — is the canvas mounted?");

  const dpr = window.devicePixelRatio || 1;

  if (framing === "full") {
    // The whole diagram at its natural size, shrunk only to keep the physical width and height
    // (logical × dpr) under MAX_PHYSICAL_PX. Independent of where the user has panned or zoomed.
    const frame = fullDiagramFrame(computeFullBounds(reactFlowInstance, kindOverlayFor(diagram)), {
      maxWidth: Math.floor(MAX_PHYSICAL_PX / dpr),
      maxHeight: Math.floor(MAX_PHYSICAL_PX / dpr),
    });
    try {
      const viewport = viewportElement();
      const blob = await withEdgeLabelsAtDiagramScale(viewport, () =>
        toBlob(viewport, {
          ...fullFrameCaptureOptions(frame),
          pixelRatio: dpr,
          backgroundColor: "transparent",
        }),
      );
      if (!blob) throw new Error("PNG encoding returned empty result");
      return blob;
    } catch (err) {
      throw exportError(
        `Failed to generate full-diagram PNG (${frame.width}×${frame.height}px)`,
        err,
      );
    }
  }

  // viewport: capture at native resolution, minimum 800×600
  const rect = pane.getBoundingClientRect();
  const { width, height } = clampSize(rect.width, rect.height);

  if (width <= 0 || height <= 0) {
    throw new Error(`Invalid viewport dimensions: ${Math.round(width)}×${Math.round(height)}px`);
  }

  try {
    const blob = await toBlob(pane, {
      width,
      height,
      pixelRatio: dpr,
      backgroundColor: "transparent",
    });
    if (!blob) throw new Error("PNG encoding returned empty result");
    return blob;
  } catch (err) {
    throw exportError(`Failed to generate viewport PNG`, err);
  }
}

function clampSize(
  width: number,
  height: number,
  maxWidth = Infinity,
): { width: number; height: number } {
  const w = Math.max(MIN_WIDTH, Math.min(width, maxWidth));
  const h = Math.max(MIN_HEIGHT, height);
  return { width: w, height: h };
}
