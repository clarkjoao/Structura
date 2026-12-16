import { useEffect, useRef } from "react";
import { useStore, useStoreApi, type ReactFlowInstance } from "@xyflow/react";
import type { Diagram, DiagramModel, Flow } from "@/features/diagram";
import { useDiagramStore } from "@/features/diagram";
import {
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  FIT_VIEW_DURATION_MS,
  FIT_VIEW_INITIAL_PADDING,
  FIT_VIEW_MAX_ZOOM,
  FIT_VIEW_READING_PADDING,
  VIEWPORT_MIN_ZOOM,
} from "../canvas.constants";
import { useCanvasPreferencesStore } from "../preferences";
import { useFrameReadStep } from "../flow/reading/useFrameReadStep";
import { resolveWheelIntent } from "./resolve-wheel-intent";
import { computeViewportOccupancy } from "./useViewportOccupancy";
import { frameDiagram } from "../focus/frameDiagram";
import { activeKindOverlay } from "../focus/useFrameDiagram";

interface UseCanvasEffectsParams {
  diagram: Diagram | DiagramModel | null | undefined;
  reactFlowInstance: ReactFlowInstance;
  isPlaying: boolean;
  activeFlow?: Flow | null;
  currentStepId?: string | null;
  onClearSelection: () => void;
  skipInitialFit?: boolean;
}

interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

interface PendingWheelFrame {
  dx: number;
  dy: number;
  zoomFactor: number;
  cursor: { x: number; y: number } | null;
  hasPan: boolean;
  hasZoom: boolean;
}

function clampZoom(zoom: number): number {
  return Math.min(CANVAS_MAX_ZOOM, Math.max(CANVAS_MIN_ZOOM, zoom));
}

function emptyPendingWheel(): PendingWheelFrame {
  return { dx: 0, dy: 0, zoomFactor: 1, cursor: null, hasPan: false, hasZoom: false };
}

function cursorCenteredZoom(
  viewport: Viewport,
  cursor: { x: number; y: number } | null,
  factor: number,
  paneRect: DOMRect | null,
): Viewport {
  const nextZoom = clampZoom(viewport.zoom * factor);
  if (!cursor || !paneRect) {
    return { x: viewport.x, y: viewport.y, zoom: nextZoom };
  }
  const offsetX = cursor.x - paneRect.left;
  const offsetY = cursor.y - paneRect.top;
  const worldX = (offsetX - viewport.x) / viewport.zoom;
  const worldY = (offsetY - viewport.y) / viewport.zoom;
  return {
    x: offsetX - worldX * nextZoom,
    y: offsetY - worldY * nextZoom,
    zoom: nextZoom,
  };
}

/**
 * New diagrams are created with viewport {0, 0, 1} (see diagram.slice.ts), so
 * a default viewport means "never panned/zoomed" and we fit the view instead.
 */
/** Below this share of nodes inside a restored viewport, the canvas fits the view instead. */
const MIN_RESTORED_VIEWPORT_OCCUPANCY = 0.2;

function hasSavedViewport(
  viewport: { x: number; y: number; zoom: number } | undefined,
): viewport is { x: number; y: number; zoom: number } {
  if (!viewport) return false;
  return viewport.x !== 0 || viewport.y !== 0 || viewport.zoom !== 1;
}

export function useCanvasEffects({
  diagram,
  reactFlowInstance,
  isPlaying,
  activeFlow,
  currentStepId,
  onClearSelection,
  skipInitialFit = false,
}: UseCanvasEffectsParams) {
  const diagramId = diagram?.id ?? null;
  const store = useStoreApi();
  const scrollMode = useCanvasPreferencesStore((state) => state.scrollMode);

  // The one owner of the opening viewport: the editor's <ReactFlow> gets no `fitView` prop.
  // With both, React Flow's own fit (its default min zoom, once nodes are measured) and this
  // one raced, and whichever landed last decided the opening zoom; React Flow's fit could
  // also persist its viewport before this read it and turn this fit into a restore.
  useEffect(() => {
    if (!diagramId || skipInitialFit) return;
    const fit = () => {
      const options = {
        padding: FIT_VIEW_INITIAL_PADDING,
        minZoom: VIEWPORT_MIN_ZOOM,
        maxZoom: FIT_VIEW_MAX_ZOOM,
        duration: 0,
      };
      const fitted = reactFlowInstance.fitView(options);
      // The kind overlay (the phase band) sits beside the nodes, unknown to React Flow's
      // fit: once that fit has measured and applied, frame the band too, before the paint.
      if (activeKindOverlay())
        void fitted.then(() =>
          frameDiagram(reactFlowInstance, store.getState(), activeKindOverlay(), options),
        );
    };
    // Non-reactive read: subscribing to the viewport would re-run this
    // effect on every pan/zoom (onMoveEnd persists it to the store).
    if (!hasSavedViewport(useDiagramStore.getState().diagrams[diagramId]?.viewport)) {
      // Asked now, React Flow holds the fit until it has measured the nodes and applies it
      // before they paint, as its own `fitView` prop did. Asked later, the canvas would
      // paint a frame or two at the default zoom first.
      fit();
      return;
    }
    let cancelled = false;
    const id = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (cancelled) return;
        const savedViewport = useDiagramStore.getState().diagrams[diagramId]?.viewport;
        if (hasSavedViewport(savedViewport)) {
          // A saved viewport that leaves most of the diagram off screen (a stale pan from
          // before the content moved, a different window size) opens on a sliver: fit instead.
          const { nodeLookup, width, height } = store.getState();
          const occupancy = computeViewportOccupancy(
            Array.from(nodeLookup.values()),
            [savedViewport.x, savedViewport.y, savedViewport.zoom],
            width,
            height,
          );
          const mostlyOffScreen =
            occupancy.nodeCount > 0 &&
            occupancy.visibleCount / occupancy.nodeCount < MIN_RESTORED_VIEWPORT_OCCUPANCY;
          if (!mostlyOffScreen) {
            void reactFlowInstance.setViewport(savedViewport, { duration: 0 });
            return;
          }
        }
        fit();
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(id);
    };
  }, [diagramId, reactFlowInstance, skipInitialFit, store]);

  useEffect(() => {
    if (!isPlaying) return;
    onClearSelection();
  }, [isPlaying, onClearSelection]);

  useEffect(() => {
    const wrapperEl = document.querySelector<HTMLElement>(".react-flow__renderer");
    if (!wrapperEl || !diagramId) return;

    // Trackpads emit many wheel events per frame. Applying each one with setViewport
    // notifies every React Flow subscriber (and walks occupancy) N times — that is the
    // "sticky" feel vs a mouse that only notches a few times a second. Coalesce to one
    // write per animation frame; compose pan deltas and multiply zoom factors.
    let pending = emptyPendingWheel();
    let rafId = 0;

    const flushWheelFrame = () => {
      rafId = 0;
      const paneRect = wrapperEl.getBoundingClientRect();
      let next = reactFlowInstance.getViewport();

      if (pending.hasZoom) {
        next = cursorCenteredZoom(next, pending.cursor, pending.zoomFactor, paneRect);
      }
      if (pending.hasPan) {
        next = { x: next.x - pending.dx, y: next.y - pending.dy, zoom: next.zoom };
      }

      pending = emptyPendingWheel();
      reactFlowInstance.setViewport(next, { duration: 0 });
    };

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Own the gesture fully — with zoomOnPinch left on, d3-zoom also handles
      // ctrl+wheel (trackpad pinch) and the two writers fight.
      e.stopImmediatePropagation();

      const paneRect = wrapperEl.getBoundingClientRect();
      const intent = resolveWheelIntent(e, scrollMode, paneRect.height);

      if (intent.kind === "zoom") {
        if (intent.factor === 1) return;
        pending.hasZoom = true;
        pending.zoomFactor *= intent.factor;
        pending.cursor = { x: e.clientX, y: e.clientY };
      } else {
        if (intent.dx === 0 && intent.dy === 0) return;
        pending.hasPan = true;
        pending.dx += intent.dx;
        pending.dy += intent.dy;
      }

      if (rafId === 0) {
        rafId = window.requestAnimationFrame(flushWheelFrame);
      }
    };

    wrapperEl.addEventListener("wheel", handleWheel, { passive: false, capture: true });
    return () => {
      wrapperEl.removeEventListener("wheel", handleWheel, { capture: true });
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, [reactFlowInstance, diagramId, scrollMode]);

  /**
   * Reframe when the reading gives the canvas its column back.
   *
   * The reading rail is a column beside the canvas, not a card over it, so
   * going in takes its width off the canvas and coming out hands it back.
   * React Flow keeps the viewport transform across a resize, and on the way
   * out nothing else reframes — the diagram would sit where the last step left
   * it, zoomed into a corner of a canvas that just grew.
   *
   * Waiting on the width React Flow reports rather than on a frame or two:
   * the size reaches its store through a ResizeObserver, and fitting before
   * that arrives measures against the width the canvas has just stopped
   * having. On the way in there is nothing to do here — the effect below
   * frames the step being read, and now waits on the same width.
   */
  const paneWidth = useStore((state) => state.width);
  const readingWasOpenRef = useRef(isPlaying);
  const reframeOnResizeRef = useRef(false);

  useEffect(() => {
    const wasOpen = readingWasOpenRef.current;
    readingWasOpenRef.current = isPlaying;
    // Assigned rather than raised, so a reading that opens again drops a
    // reframe the canvas never got round to: the way in has its own framing,
    // and an unclaimed flag would spend itself on that instead.
    reframeOnResizeRef.current = wasOpen && !isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    if (!reframeOnResizeRef.current) return;
    reframeOnResizeRef.current = false;

    // Next frame: leaving a reading re-renders every node as it comes back to
    // full strength, and a pan-and-zoom transition started in the middle of
    // that commit is dropped before it draws anything.
    let cancelled = false;
    const id = requestAnimationFrame(() => {
      if (cancelled) return;
      void frameDiagram(reactFlowInstance, store.getState(), activeKindOverlay(), {
        duration: FIT_VIEW_DURATION_MS,
        padding: FIT_VIEW_READING_PADDING,
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(id);
    };
  }, [paneWidth, reactFlowInstance, store]);

  useFrameReadStep({
    reactFlowInstance,
    isReading: isPlaying,
    flow: activeFlow,
    currentStepId,
  });
}
