import type { Component } from "@/features/diagram/model/component.types";
import type { NodeLayout } from "@/features/diagram/model/layout.types";
import { isAncestorLocked } from "@/features/diagram/utils/component-lock";
import type { AppliedLayout } from "./applyLayout";
import type { LayoutGraph, LayoutResult } from "./contract";

/**
 * Locked elements stay where they are when the diagram is arranged.
 *
 * A locked element cannot be dragged, and an arrangement must not do what the hand may not:
 * the lock is the "pin". ELK lays the whole diagram out as if nothing were locked; this puts
 * each held element back at the place it has inside its container, then slides what ELK placed
 * onto it further down until nothing overlaps (`GAP` apart). A container is held with its size
 * and everything inside it, because its children are locked through it (`isAncestorLocked`).
 *
 * A held element keeps its place in its container, not on the canvas: if the container is not
 * locked and the arrangement moves it, what is in it moves along.
 */

const GAP = 32;
const EPSILON = 0.5;

/** The ids of `graph` that arranging must not move: locked, or inside something locked. */
export function heldIds(
  components: Record<string, Component>,
  graph: LayoutGraph,
): ReadonlySet<string> {
  const held = new Set<string>();
  for (const node of graph.nodes) {
    const component = components[node.id];
    if (!component) continue;
    if (component.locked === true || isAncestorLocked(component, components)) held.add(node.id);
  }
  return held;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const overlaps = (a: Box, b: Box, gap: number): boolean =>
  a.x < b.x + b.width + gap &&
  b.x < a.x + a.width + gap &&
  a.y < b.y + b.height + gap &&
  b.y < a.y + a.height + gap;

/**
 * The smallest shift down that leaves `boxes`, moved together, `gap` clear of every obstacle.
 * Each pass jumps below the lowest obstacle still in the way, so it ends.
 */
export function shiftDownToClear(
  boxes: readonly Box[],
  obstacles: readonly Box[],
  gap: number = GAP,
): number {
  let dy = 0;
  for (let pass = 0; pass <= obstacles.length; pass++) {
    let next = dy;
    for (const box of boxes) {
      const moved = { ...box, y: box.y + dy };
      for (const obstacle of obstacles) {
        if (overlaps(moved, obstacle, gap)) {
          next = Math.max(next, obstacle.y + obstacle.height + gap - box.y);
        }
      }
    }
    if (next === dy) return dy;
    dy = next;
  }
  return dy;
}

export interface HoldInPlaceResult {
  applied: AppliedLayout[];
  /** Ids whose place within their container is not the one ELK gave them. */
  moved: ReadonlySet<string>;
}

/** Puts the held elements back where they are and clears what ELK put on them. */
export function holdInPlace({
  graph,
  applied,
  stored,
  held,
}: {
  graph: LayoutGraph;
  /** ELK's result as `toAppliedLayouts` wrote it: before containers are fitted. */
  applied: readonly AppliedLayout[];
  stored: Record<string, NodeLayout>;
  held: ReadonlySet<string>;
}): HoldInPlaceResult {
  const entries = new Map(applied.map((entry) => [entry.elementId, { ...entry }]));
  const original = new Map(applied.map((entry) => [entry.elementId, entry]));
  const present = new Set(graph.nodes.map((node) => node.id));
  const sizeOf = (id: string): { width: number; height: number } => {
    const node = graph.nodes.find((candidate) => candidate.id === id);
    const entry = entries.get(id);
    return {
      width: entry?.width ?? node?.width ?? 0,
      height: entry?.height ?? node?.height ?? 0,
    };
  };

  for (const id of held) {
    const entry = entries.get(id);
    const layout = stored[id];
    if (!entry || !layout) continue;
    entry.x = layout.x;
    entry.y = layout.y;
    // A container is held at the size it has; its children are held inside it.
    if (entry.width !== undefined && layout.width !== undefined) entry.width = layout.width;
    if (entry.height !== undefined && layout.height !== undefined) entry.height = layout.height;
  }

  // Siblings, grouped by the container their place is relative to.
  const groups = new Map<string | null, string[]>();
  for (const node of graph.nodes) {
    if (!entries.has(node.id)) continue;
    const key = node.parentId !== null && present.has(node.parentId) ? node.parentId : null;
    groups.set(key, [...(groups.get(key) ?? []), node.id]);
  }

  for (const ids of groups.values()) {
    const fixed: Box[] = ids
      .filter((id) => held.has(id) && stored[id])
      .map((id) => ({ x: entries.get(id)!.x, y: entries.get(id)!.y, ...sizeOf(id) }));
    if (fixed.length === 0) continue;
    const placed = [...fixed];
    const free = ids
      .filter((id) => !held.has(id))
      .sort(
        (a, b) => entries.get(a)!.y - entries.get(b)!.y || entries.get(a)!.x - entries.get(b)!.x,
      );
    for (const id of free) {
      const entry = entries.get(id)!;
      const box = { x: entry.x, y: entry.y, ...sizeOf(id) };
      entry.y += shiftDownToClear([box], placed);
      placed.push({ ...box, y: entry.y });
    }
  }

  const moved = new Set<string>();
  for (const [id, entry] of entries) {
    const before = original.get(id)!;
    if (Math.abs(entry.x - before.x) > EPSILON || Math.abs(entry.y - before.y) > EPSILON) {
      moved.add(id);
    }
  }
  return { applied: applied.map((entry) => entries.get(entry.elementId)!), moved };
}

/**
 * The result with the routes of the edges that touch a moved element (or one inside a moved
 * container) taken out: they were drawn for places the elements no longer have, so those edges
 * fall back to the default route instead of cutting through what is now there.
 */
export function withoutStaleRoutes(
  graph: LayoutGraph,
  result: LayoutResult,
  moved: ReadonlySet<string>,
): LayoutResult {
  if (moved.size === 0) return result;
  const parentOf = new Map(graph.nodes.map((node) => [node.id, node.parentId]));
  const touchesMoved = (id: string): boolean => {
    const seen = new Set<string>();
    let current: string | null | undefined = id;
    while (current && !seen.has(current)) {
      if (moved.has(current)) return true;
      seen.add(current);
      current = parentOf.get(current);
    }
    return false;
  };
  const edgeRoutes = new Map(result.edgeRoutes);
  for (const edge of graph.edges) {
    if (touchesMoved(edge.sourceId) || touchesMoved(edge.targetId)) edgeRoutes.delete(edge.id);
  }
  return { ...result, edgeRoutes };
}
