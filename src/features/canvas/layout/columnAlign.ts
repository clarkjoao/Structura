import type { LayoutBox, LayoutGraph, LayoutResult } from "./contract";

/** Nodes whose x differs by less than this are in the same column. */
const SAME_COLUMN = 1;

/**
 * Right-aligns each column: every node of a layer ends on the same vertical line, the widest
 * node's right edge, so the lines leaving a column start from one axis even when the nodes are
 * narrower. ELK places a layer's nodes by their left edge; a narrower node moves right inside the
 * space its column already takes, so the gap to the next column and the size of the diagram do
 * not change, and a node's own width, height and row stay as they are.
 *
 * The routes need no change: they are re-attached to each node's handles afterwards
 * (`alignElkRouteToHandles`), and a node only ever moves toward the next column's channel.
 * A graph laid out top to bottom runs this on the mirrored graph (`axis.ts`), where it aligns the
 * bottom edges of a row.
 */
export function alignColumnsRight(graph: LayoutGraph, result: LayoutResult): LayoutResult {
  const parentOf = new Map(graph.nodes.map((node) => [node.id, node.parentId]));
  const groups = new Map<string, Array<[string, LayoutBox]>>();
  for (const [id, box] of result.boxes) {
    const parentId = parentOf.get(id) ?? null;
    const key = `${parentId ?? ""}|${Math.round(box.x / SAME_COLUMN)}`;
    const group = groups.get(key);
    if (group) group.push([id, box]);
    else groups.set(key, [[id, box]]);
  }

  const boxes = new Map(result.boxes);
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const right = Math.max(...group.map(([, box]) => box.x + box.width));
    for (const [id, box] of group) {
      if (box.x + box.width !== right) boxes.set(id, { ...box, x: right - box.width });
    }
  }
  return { ...result, boxes };
}
