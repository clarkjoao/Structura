import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useStore, type ReactFlowState } from "@xyflow/react";
import {
  placeFloatingToolbar,
  toScreenRect,
  type ScreenRect,
  type ScreenSize,
} from "./floatingToolbarPlacement";
import { useCanvasInsetsStore, visibleViewport } from "./canvasInsets.store";

/** A box in flow coordinates. */
interface FlowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface FloatingSelectionToolbarProps {
  /** Nodes the toolbar acts on; with several it follows their bounding box. */
  nodeIds?: readonly string[];
  /** A box in flow coordinates, for what is not a node (an edge's label point). */
  flowRect?: FlowRect;
  /**
   * Room, in screen pixels, around `flowRect`'s centre that the toolbar must
   * keep clear: something drawn there at one size whatever the zoom, such as an
   * edge label. Without it the toolbar sits on top of that label.
   */
  screenClearance?: ScreenSize;
  /**
   * Draws the toolbar at the top centre of the canvas, not by the target: for a selection that
   * has no single place (several edges). The target is still needed to know there is a selection.
   */
  centered?: boolean;
  children: ReactNode;
}

interface View {
  rect: ScreenRect | null;
  viewport: ScreenSize;
}

const TOOLBAR_Z_INDEX = 5;
/** Distance from the canvas top for a centred toolbar, clear of the toolbar row above it. */
const CENTERED_TOP_MARGIN = 16;

function flowBounds(state: ReactFlowState, nodeIds?: readonly string[]): FlowRect | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const id of nodeIds ?? []) {
    const node = state.nodeLookup.get(id);
    if (!node || node.hidden) continue;
    const at = node.internals.positionAbsolute;
    const width = node.measured.width ?? node.width ?? 0;
    const height = node.measured.height ?? node.height ?? 0;
    minX = Math.min(minX, at.x);
    minY = Math.min(minY, at.y);
    maxX = Math.max(maxX, at.x + width);
    maxY = Math.max(maxY, at.y + height);
  }
  if (minX === Infinity) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function sameView(a: View, b: View): boolean {
  if (a === b) return true;
  if (a.viewport.width !== b.viewport.width || a.viewport.height !== b.viewport.height) {
    return false;
  }
  if (a.rect === null || b.rect === null) return a.rect === b.rect;
  return (
    a.rect.x === b.rect.x &&
    a.rect.y === b.rect.y &&
    a.rect.width === b.rect.width &&
    a.rect.height === b.rect.height
  );
}

/**
 * The selection's toolbar, drawn in screen space instead of inside the
 * zoomed viewport. Two things follow from that and are the point of it:
 *
 *  - It is the same size at every zoom; a toolbar inside the viewport shrinks
 *    to nothing when zoomed out and balloons when zoomed in.
 *  - It is placed against the canvas, not the node, so it stays on screen and
 *    reachable when the selection is a group bigger than the viewport.
 *
 * Children are the caller's own elements, so a viewport change re-renders only
 * this wrapper, never the toolbar's contents.
 */
export function FloatingSelectionToolbar({
  nodeIds,
  flowRect,
  screenClearance,
  centered = false,
  children,
}: FloatingSelectionToolbarProps) {
  const domNode = useStore((state) => state.domNode);
  const rightInset = useCanvasInsetsStore((state) => state.right);
  const view = useStore((state): View => {
    const [tx, ty, zoom] = state.transform;
    const box = flowRect ?? flowBounds(state, nodeIds);
    return {
      viewport: { width: state.width, height: state.height },
      rect: box && toScreenRect(box, [tx, ty, zoom], screenClearance),
    };
  }, sameView);

  const hasTarget = view.rect !== null;
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<ScreenSize | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const { offsetWidth: width, offsetHeight: height } = element;
      setSize((prev) =>
        prev && prev.width === width && prev.height === height ? prev : { width, height },
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [domNode, hasTarget]);

  if (!domNode || !view.rect) return null;

  // The panel on the right covers part of the canvas: the toolbar belongs to what is left.
  const viewport = visibleViewport(view.viewport, rightInset);
  const placement = !size
    ? null
    : centered
      ? {
          x: Math.round((viewport.width - size.width) / 2),
          y: CENTERED_TOP_MARGIN,
          side: "top" as const,
        }
      : placeFloatingToolbar({ target: view.rect, toolbar: size, viewport });

  return createPortal(
    <div
      ref={ref}
      className="nodrag nopan pointer-events-auto absolute left-0 top-0 w-max"
      style={{
        zIndex: TOOLBAR_Z_INDEX,
        visibility: placement ? "visible" : "hidden",
        transform: placement ? `translate(${placement.x}px, ${placement.y}px)` : undefined,
      }}
      data-toolbar-side={placement?.side}
    >
      {children}
    </div>,
    domNode,
  );
}
