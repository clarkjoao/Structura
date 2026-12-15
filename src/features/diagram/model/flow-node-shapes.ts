import type { FlowNodeShape } from "./component.types";

/** Every flowchart shape; a `Record` so a shape added to the union without this list fails to compile. */
const SHAPES: Record<FlowNodeShape, true> = {
  rectangle: true,
  rounded: true,
  stadium: true,
  diamond: true,
  hexagon: true,
  parallelogram: true,
  cylinder: true,
  circle: true,
  subroutine: true,
  start: true,
  end: true,
  document: true,
  event: true,
  "junction-and": true,
  "junction-or": true,
  annotation: true,
  evidence: true,
};

export const FLOW_NODE_SHAPES: readonly FlowNodeShape[] = Object.keys(SHAPES) as FlowNodeShape[];

export function isFlowNodeShape(value: unknown): value is FlowNodeShape {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(SHAPES, value);
}
