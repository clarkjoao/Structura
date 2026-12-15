import type { DiagramDirection } from "./diagram.types";

/**
 * The absolute sides the cross axis uses, by reading direction (ADR-0013 and its amendment):
 * forward — down (LR) or right (TB), the way a decision's "no" leaves — and back — up or left,
 * the way a compensation or a return goes across the lanes. The main axis is never stored.
 * In the model so kinds and the canvas share it without the kinds importing the canvas.
 */
export function crossAxisSides(direction: DiagramDirection = "LR"): {
  sourceSide: "bottom" | "right";
  targetSide: "top" | "left";
  backSourceSide: "top" | "left";
  backTargetSide: "bottom" | "right";
} {
  return direction === "TB"
    ? { sourceSide: "right", targetSide: "left", backSourceSide: "left", backTargetSide: "right" }
    : { sourceSide: "bottom", targetSide: "top", backSourceSide: "top", backTargetSide: "bottom" };
}
