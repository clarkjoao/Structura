import type { ReactFlowInstance } from "@xyflow/react";
import type { KindOverlay } from "@/features/diagram-kinds/kind.types";
import { overlayBounds, unionRect } from "@/features/diagram-kinds/overlay.geometry";

export interface FullBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The frame a full-diagram capture is drawn into: its size and the viewport transform for it. */
export interface FullFrame {
  /** Logical size of the image, in CSS pixels. */
  width: number;
  height: number;
  /** The `.react-flow__viewport` transform that puts the whole diagram in that frame. */
  transform: string;
  zoom: number;
}

/** Room around the diagram, in flow units. */
const PADDING = 40;

/**
 * The bounding box of every visible node, in flow coordinates.
 *
 * Asks React Flow by node id, so a node inside a panel counts at its absolute position: a node's
 * own `position` is relative to its parent, which is what made nested diagrams mis-framed.
 * The kind overlay, when the diagram has one, is counted too.
 */
export function computeFullBounds(
  reactFlowInstance: Pick<ReactFlowInstance, "getNodes" | "getNodesBounds">,
  overlay: KindOverlay | null = null,
): FullBounds {
  const ids = reactFlowInstance
    .getNodes()
    .filter((node) => !node.hidden)
    .map((node) => node.id);
  // What a kind draws beside the nodes (the phase band) takes no layout room, so React Flow does
  // not count it; left out, the band's top row is cut and its accents with it.
  const extra = overlay ? overlayBounds(overlay) : null;
  if (ids.length === 0 && !extra) return { x: 0, y: 0, width: 800, height: 600 };
  const nodes = ids.length > 0 ? reactFlowInstance.getNodesBounds(ids) : null;
  const bounds = unionRect(nodes, extra)!;
  return {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width || 800,
    height: bounds.height || 600,
  };
}

/**
 * The frame that holds the whole diagram at its natural size (zoom 1), shrunk to fit within
 * `maxWidth` × `maxHeight` when it is larger. It depends only on the diagram, never on where
 * the user has panned or zoomed.
 */
export function fullDiagramFrame(
  bounds: FullBounds,
  limits: { maxWidth: number; maxHeight: number },
): FullFrame {
  const contentWidth = bounds.width + 2 * PADDING;
  const contentHeight = bounds.height + 2 * PADDING;
  const zoom = Math.min(1, limits.maxWidth / contentWidth, limits.maxHeight / contentHeight);
  const width = Math.max(1, Math.round(contentWidth * zoom));
  const height = Math.max(1, Math.round(contentHeight * zoom));
  const x = (PADDING - bounds.x) * zoom;
  const y = (PADDING - bounds.y) * zoom;
  return { width, height, zoom, transform: `translate(${x}px, ${y}px) scale(${zoom})` };
}

/** The element a full-diagram capture draws: React Flow's viewport (nodes, edges, overlays). */
export function viewportElement(): HTMLElement {
  const viewport = document.querySelector<HTMLElement>(".react-flow__viewport");
  if (!viewport) throw new Error("React Flow viewport not found — is the canvas mounted?");
  return viewport;
}

/**
 * The html-to-image options that draw the viewport into `frame`. The size and transform apply to
 * the clone html-to-image renders, so the canvas on screen never moves.
 */
export function fullFrameCaptureOptions(frame: FullFrame) {
  return {
    width: frame.width,
    height: frame.height,
    style: {
      width: `${frame.width}px`,
      height: `${frame.height}px`,
      transform: frame.transform,
    },
  };
}

/**
 * Runs a full-diagram capture with the edge labels at the diagram's own scale, and shown.
 *
 * On screen, edge labels counter-scale the zoom (`--edge-label-scale`, `EdgeLabelPortal`) so
 * they keep one size, and hide below a zoom. html-to-image copies each element's computed style
 * into its clone, so a capture taken while zoomed out drew them oversized next to the diagram
 * it redraws at its own scale, and a capture taken far out drew none. For the capture's
 * duration they are set to scale 1 and shown, then put back as they were.
 */
export async function withEdgeLabelsAtDiagramScale<T>(
  viewport: HTMLElement,
  capture: () => Promise<T>,
): Promise<T> {
  const containers = [...viewport.querySelectorAll<HTMLElement>("[data-labels-collapsed]")];
  const saved = containers.map((container) => ({
    container,
    scale: container.style.getPropertyValue("--edge-label-scale"),
    collapsed: container.dataset.labelsCollapsed,
  }));
  for (const { container } of saved) {
    container.style.setProperty("--edge-label-scale", "1");
    container.dataset.labelsCollapsed = "false";
  }
  try {
    return await capture();
  } finally {
    for (const { container, scale, collapsed } of saved) {
      if (scale) container.style.setProperty("--edge-label-scale", scale);
      else container.style.removeProperty("--edge-label-scale");
      if (collapsed === undefined) delete container.dataset.labelsCollapsed;
      else container.dataset.labelsCollapsed = collapsed;
    }
  }
}
