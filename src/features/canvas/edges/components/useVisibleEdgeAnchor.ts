import { useMemo } from "react";
import { useStore } from "@xyflow/react";
import type { Point } from "@/features/diagram";
import { pickVisibleAnchor, samplePath } from "../geometry/visibleAnchor";
import {
  useCanvasInsetsStore,
  visibleViewport,
} from "@/features/canvas/selection-actions/canvasInsets.store";

/**
 * The point an edge's toolbar is anchored to: the edge's own anchor while it is on screen, and
 * otherwise the middle of the part of the edge that is. Follows pan and zoom, so the toolbar
 * rides along the edge as the reader moves.
 *
 * Only a selected edge mounts the toolbar that calls this, so the rest of the edges do not follow
 * the viewport.
 */
export function useVisibleEdgeAnchor(path: string | undefined, preferred: Point): Point {
  const transform = useStore((state) => state.transform);
  const width = useStore((state) => state.width);
  const height = useStore((state) => state.height);
  const rightInset = useCanvasInsetsStore((state) => state.right);
  const samples = useMemo(() => (path ? samplePath(path) : []), [path]);
  return useMemo(
    () =>
      pickVisibleAnchor({
        samples,
        preferred,
        transform,
        // Not behind the panel on the right.
        viewport: visibleViewport({ width, height }, rightInset),
      }),
    // `preferred` is a fresh object each render of the edge; its numbers are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [samples, preferred.x, preferred.y, transform, width, height, rightInset],
  );
}
