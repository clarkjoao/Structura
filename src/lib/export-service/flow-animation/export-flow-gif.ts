import type { ReactFlowInstance } from "@xyflow/react";
import type { Diagram, Flow } from "@/features/diagram";
import { exportPng } from "../export-png";
import { renderFlowAnimation, type FlowAnimationOptions } from "./export-flow-animation";
import { containRect, fitFrameSize } from "./plan-frames";
import type { RasterFrame } from "./types";

/** The longer edge of the GIF. A flow is documentation, not a poster: keeps the file shareable. */
const MAX_GIF_EDGE = 1280;

/** Two animation frames and a beat: React has rendered the step and the canvas has repainted. */
export function waitForPaint(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 80))),
  );
}

/**
 * Captures the canvas as a frame the size of the first one, on white (a GIF has no half-transparent
 * pixels, and the PNG export is transparent). A later capture with other proportions (the framing
 * moved between steps) is fitted inside that size, centred, never stretched.
 */
function createCanvasCapture(diagram: Diagram, instance: ReactFlowInstance) {
  let size: { width: number; height: number } | null = null;
  return async (): Promise<RasterFrame> => {
    const blob = await exportPng(diagram, "full", instance);
    const bitmap = await createImageBitmap(blob);
    try {
      size ??= fitFrameSize(bitmap.width, bitmap.height, MAX_GIF_EDGE);
      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Canvas 2D context unavailable");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, size.width, size.height);
      const at = containRect(bitmap.width, bitmap.height, size);
      ctx.drawImage(bitmap, at.x, at.y, at.width, at.height);
      return {
        width: size.width,
        height: size.height,
        data: ctx.getImageData(0, 0, size.width, size.height).data,
      };
    } finally {
      bitmap.close();
    }
  };
}

/**
 * Step-by-step playback of `flow` as an animated GIF. `showStep` is the caller's way of putting the
 * canvas on a step (the flow mode); the encoder is imported here, on first use.
 */
export async function exportFlowGif(
  diagram: Diagram,
  flow: Flow,
  instance: ReactFlowInstance,
  showStep: (stepId: string) => void,
  options: FlowAnimationOptions = {},
): Promise<Blob> {
  const { GifEncoder } = await import("./gif-encoder");
  return renderFlowAnimation(
    flow,
    {
      showStep: async (stepId) => {
        showStep(stepId);
        await waitForPaint();
      },
      capture: createCanvasCapture(diagram, instance),
      createEncoder: () => new GifEncoder(),
    },
    options,
  );
}
