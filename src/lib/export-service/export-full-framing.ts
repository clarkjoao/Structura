import type { ReactFlowInstance } from "@xyflow/react";

export interface FullBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Compute the bounding box that contains every node in the flow.
 */
export function computeFullBounds(reactFlowInstance: ReactFlowInstance): FullBounds {
  const nodes = reactFlowInstance.getNodes();
  if (nodes.length === 0) return { x: 0, y: 0, width: 800, height: 600 };

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of nodes) {
    const nx = node.position.x;
    const ny = node.position.y;
    const measured = node.measured;
    const w = measured?.width ?? 200;
    const h = measured?.height ?? 100;
    if (nx < minX) minX = nx;
    if (ny < minY) minY = ny;
    if (nx + w > maxX) maxX = nx + w;
    if (ny + h > maxY) maxY = ny + h;
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX || 800,
    height: maxY - minY || 600,
  };
}

/**
 * Temporarily reposition the React Flow pane so the full diagram is visible,
 * run the capture callback, then restore the original styles.
 */
export async function withFullFraming<T>(
  pane: HTMLElement,
  bounds: FullBounds,
  capture: () => Promise<T>,
): Promise<T> {
  const renderer = pane.parentElement;

  const origTransform = pane.style.transform;
  const origWidth = pane.style.width;
  const origHeight = pane.style.height;
  const origRendererOverflow = renderer?.style.overflow ?? "";

  pane.style.transform = `translate(${-bounds.x}px, ${-bounds.y}px)`;
  pane.style.width = `${bounds.width}px`;
  pane.style.height = `${bounds.height}px`;

  if (renderer) {
    renderer.style.overflow = "visible";
  }

  try {
    return await capture();
  } finally {
    pane.style.transform = origTransform;
    pane.style.width = origWidth;
    pane.style.height = origHeight;
    if (renderer) {
      renderer.style.overflow = origRendererOverflow;
    }
  }
}
