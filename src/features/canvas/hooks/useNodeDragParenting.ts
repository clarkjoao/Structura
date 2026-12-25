import { useCallback, useEffect, useRef, useState } from "react";
import { canContain, isCompactContainer, isShownAsTab } from "@/features/elements/containment";
import { canBeReferenced } from "@/features/elements/referencing";
import type { Node, OnNodesChange, NodeChange } from "@xyflow/react";
import type { Diagram, DiagramModel } from "@/features/diagram";
import {
  isNoteComponent,
  isEndpointComponent,
  isEndpointType,
  buildChildrenIndex,
  getDescendantIdsFromIndex,
  isAncestorLocked,
  COMPONENT_TYPE_SHARED_REF,
} from "@/features/diagram";
import {
  isOutsideParentSize,
  findPanelContainingPoint,
  resolveAbsolutePosition,
  resolveAbsolutePositionFromNodeMap,
  buildNodeMap,
  buildGesturePanelIndex,
  findPanelInIndex,
  resolveAbsoluteFromIndex,
  getPanelDimensions,
  type GesturePanelIndex,
} from "../models/panelParenting";
import { getCachedCanvasSnapshot, canMoveNodeInSceneMode } from "@/features/diagram";
import { getNodeType } from "../utils/node-type-utils";
import { isCardExpanded } from "../nodes/CardNode/expandedCards";
import { toast } from "sonner";
import i18n from "@/infrastructure/i18n";

/** How often the store hears about a node's size while its resize handle is held. */
const RESIZE_COMMIT_THROTTLE_MS = 100;

interface UseNodeDragParentingParams {
  diagram: Diagram | DiagramModel | null | undefined;
  nodes: Node[];
  updateNodeLayout: (
    elementId: string,
    position: { x: number; y: number },
    dimensions?: { width: number; height: number },
  ) => void;

  /**
   * One write for a whole round of re-measured nodes. React Flow's
   * ResizeObserver can report every node on screen at once, and each separate
   * store write serialises the entire workspace.
   */
  batchUpdateNodeLayouts: (
    entries: Array<{
      elementId: string;
      position: { x: number; y: number };
      dimensions?: { width: number; height: number };
    }>,
  ) => void;

  /**
   * Every drag commit goes through this one batch action, including a single
   * node: one set() on the diagram store, one structural history checkpoint,
   * one collaboration patch. Do not add a single-node commit alongside it --
   * that would fan the gesture back out into several transactions.
   */
  batchCommitNodeDrag: (
    entries: Array<{
      nodeId: string;
      newParentId: string | null;
      newPosition: { x: number; y: number };
    }>,
  ) => void;

  /**
   * Alt+drag: instead of moving the node, a reference to it lands where it is
   * dropped, and the node stays where it was. Absent, Alt+drag is a drag.
   */
  addSharedRef?: (
    elementId: string,
    parentId: string | null,
    position: { x: number; y: number },
  ) => unknown;
}

interface UseNodeDragParentingResult {
  dragTargetPanelId: string | null;
  unparentCandidatePanelId: string | null;
  onNodesChange: OnNodesChange;
  onNodeDragStop: (event: unknown, draggedNode: Node) => void;
}

/** Whether the gesture ended with Alt (Option) held: a reference is dropped, not the node. */
function isAltDrag(event: unknown): boolean {
  return typeof event === "object" && event !== null && "altKey" in event && event.altKey === true;
}

/**
 * Marks the document while Alt is held, so the stylesheet can draw a node
 * being Alt-dragged as the reference it will drop (`[data-alt-held]`).
 */
function useAltHeldMarker(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    const set = (held: boolean) => {
      if (held) root.dataset.altHeld = "";
      else delete root.dataset.altHeld;
    };
    const onKey = (event: KeyboardEvent) => set(event.altKey);
    const onPointer = (event: PointerEvent) => set(event.altKey);
    const onBlur = () => set(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("blur", onBlur);
      set(false);
    };
  }, [enabled]);
}

/**
 * Whether `id` is nested (at any depth) inside `ancestorId`. A child never leaves its group by
 * dragging — only an explicit ungroup takes it out — so the only container a drag can move it
 * into is one nested in its current parent.
 */
function isNestedIn(
  id: string,
  ancestorId: string,
  components: Record<string, { parentId?: string | null } | undefined>,
): boolean {
  let current = components[id]?.parentId ?? null;
  const seen = new Set<string>();
  while (current && !seen.has(current)) {
    if (current === ancestorId) return true;
    seen.add(current);
    current = components[current]?.parentId ?? null;
  }
  return false;
}

/** Whether a measured size is the stored one, rounded by the DOM to whole pixels. */
function isSubPixelRemeasure(
  stored: { width?: number; height?: number },
  measured: { width: number; height: number },
): boolean {
  if (stored.width === undefined || stored.height === undefined) return false;
  return (
    Math.abs(stored.width - measured.width) < 1 && Math.abs(stored.height - measured.height) < 1
  );
}

export function useNodeDragParenting({
  diagram,
  nodes,
  updateNodeLayout,
  batchUpdateNodeLayouts,
  batchCommitNodeDrag,
  addSharedRef,
}: UseNodeDragParentingParams): UseNodeDragParentingResult {
  useAltHeldMarker(addSharedRef !== undefined);
  const diagramRef = useRef(diagram);
  diagramRef.current = diagram;
  /**
   * `nodes` changes on every frame of a drag. Closing over it directly made
   * `onNodesChange` and `onNodeDragStop` new functions each frame, and React
   * Flow tracks both — so each frame wrote them into its store and ran the
   * selector of every node on screen. Both are event handlers, so reading the
   * latest list from a ref is what the recreated closure did anyway.
   */
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const [dragTargetPanelId, setDragTargetPanelId] = useState<string | null>(null);
  const [unparentCandidatePanelId, setUnparentCandidatePanelId] = useState<string | null>(null);
  const dragTargetRef = useRef<string | null>(null);

  const draggingNodeIdsRef = useRef(new Set<string>());
  const dragStopPendingNodeIdsRef = useRef(new Set<string>());
  const lockToastShownRef = useRef(false);
  const lockToastTimeoutRef = useRef<number | null>(null);

  const dragTargetRafRef = useRef<number | null>(null);

  /**
   * Built once on the first frame of a gesture, dropped on `onNodeDragStop`.
   *
   * Panels do not move while one of their children is dragged, and a dragged
   * panel is kept out of the drop-target list along with its descendants, so
   * the answer is stable for the whole gesture. Before this, every frame re-ran
   * an O(N) `filter` over the node list (O(S * N) with a multi-selection) and
   * resolved absolute positions from a second, disagreeing coordinate source.
   */
  const gestureRef = useRef<{
    index: GesturePanelIndex;
    draggedSizes: Map<string, { width: number; height: number }>;
  } | null>(null);

  const endGesture = useCallback(() => {
    gestureRef.current = null;
  }, []);

  const ensureGesture = useCallback((draggingIds: string[]) => {
    if (gestureRef.current) return gestureRef.current;
    const activeDiagram = diagramRef.current;
    const nodes = nodesRef.current;
    if (!activeDiagram) return null;
    const r = getCachedCanvasSnapshot(activeDiagram);

    const excluded = new Set<string>();
    if (draggingIds.length > 0) {
      const childrenIndex = buildChildrenIndex(r.components);
      for (const id of draggingIds) {
        excluded.add(id);
        for (const descendant of getDescendantIdsFromIndex(id, childrenIndex)) {
          excluded.add(descendant);
        }
      }
    }

    const draggedSizes = new Map<string, { width: number; height: number }>();
    if (draggingIds.length > 0) {
      const wanted = new Set(draggingIds);
      for (const node of nodes) {
        if (wanted.has(node.id)) draggedSizes.set(node.id, getPanelDimensions(node));
      }
    }

    gestureRef.current = {
      index: buildGesturePanelIndex(nodes, r.components, r.nodeLayouts, excluded),
      draggedSizes,
    };
    return gestureRef.current;
  }, []);

  const pendingLayoutUpdatesRef = useRef(new Map<string, { width: number; height: number }>());
  const layoutUpdateRafRef = useRef<number | null>(null);
  /** The trailing timer that paces writes while a resize handle is held. */
  const resizeThrottleRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushPendingLayoutUpdates = useCallback(() => {
    layoutUpdateRafRef.current = null;
    if (resizeThrottleRef.current !== null) {
      clearTimeout(resizeThrottleRef.current);
      resizeThrottleRef.current = null;
    }
    if (!diagramRef.current) return;
    const pending = pendingLayoutUpdatesRef.current;
    if (pending.size === 0) return;
    const snapshot = getCachedCanvasSnapshot(diagramRef.current);
    const copy = new Map(pending);
    pending.clear();
    const entries: Array<{
      elementId: string;
      position: { x: number; y: number };
      dimensions?: { width: number; height: number };
    }> = [];
    for (const [elementId, dimensions] of copy) {
      const layout = snapshot.nodeLayouts[elementId];
      if (!layout) continue;
      entries.push({ elementId, position: { x: layout.x, y: layout.y }, dimensions });
    }
    // One write, however many nodes were re-measured.
    if (entries.length > 0) batchUpdateNodeLayouts(entries);
  }, [batchUpdateNodeLayouts]);

  useEffect(
    () => () => {
      if (layoutUpdateRafRef.current !== null) {
        cancelAnimationFrame(layoutUpdateRafRef.current);
        layoutUpdateRafRef.current = null;
      }
      flushPendingLayoutUpdates();
    },
    [flushPendingLayoutUpdates],
  );

  /**
   * Flush dimension batches on pointer release so the store catches up before
   * `useLocalNodes` merges — avoids one frame where local resize was released
   * but Zustand still had the previous width/height.
   */
  useEffect(() => {
    const onPointerUp = () => {
      if (layoutUpdateRafRef.current !== null) {
        cancelAnimationFrame(layoutUpdateRafRef.current);
        layoutUpdateRafRef.current = null;
      }
      flushPendingLayoutUpdates();
    };
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [flushPendingLayoutUpdates]);

  const handlePositionChange = useCallback(
    (change: NodeChange) => {
      if (change.type !== "position" || !change.position) return;
      const activeDiagram = diagramRef.current;
      if (!activeDiagram) return;

      const r = getCachedCanvasSnapshot(activeDiagram);
      const comp = r.components[change.id];
      if (comp && isEndpointComponent(comp)) return;

      if (change.dragging && comp?.parentId && draggingNodeIdsRef.current.has(comp.parentId)) {
        return;
      }

      if (!change.dragging) {
        if (dragStopPendingNodeIdsRef.current.has(change.id)) {
          dragStopPendingNodeIdsRef.current.delete(change.id);
          return;
        }

        if (!canMoveNodeInSceneMode(activeDiagram, change.id)) {
          toast.error(i18n.t("versions.baseMoveBlocked"));
          return;
        }
        if (comp && (comp.locked === true || isAncestorLocked(comp, r.components))) {
          if (!lockToastShownRef.current) {
            lockToastShownRef.current = true;
            toast.error(i18n.t("elementPanel.lockedDragBlocked"));
            if (lockToastTimeoutRef.current !== null) {
              window.clearTimeout(lockToastTimeoutRef.current);
            }
            lockToastTimeoutRef.current = window.setTimeout(() => {
              lockToastShownRef.current = false;
              lockToastTimeoutRef.current = null;
            }, 1500);
          }
          return;
        }
        updateNodeLayout(change.id, change.position);
        return;
      }

      if (!canMoveNodeInSceneMode(activeDiagram, change.id)) {
        return;
      }

      if (comp && (comp.locked === true || isAncestorLocked(comp, r.components))) {
        if (!lockToastShownRef.current) {
          lockToastShownRef.current = true;
          toast.error(i18n.t("elementPanel.lockedDragBlocked"));
          if (lockToastTimeoutRef.current !== null) {
            window.clearTimeout(lockToastTimeoutRef.current);
          }
          lockToastTimeoutRef.current = window.setTimeout(() => {
            lockToastShownRef.current = false;
            lockToastTimeoutRef.current = null;
          }, 1500);
        }
        return;
      }

      if (!comp || isNoteComponent(comp) || isEndpointComponent(comp)) return;

      const gesture = gestureRef.current;
      if (!gesture) return;
      const { index, draggedSizes } = gesture;

      let absX = change.position.x;
      let absY = change.position.y;

      if (comp.parentId) {
        const absolute = resolveAbsoluteFromIndex(index, comp.parentId, change.position);
        absX = absolute.x;
        absY = absolute.y;

        const parentSize = index.sizeById.get(comp.parentId);
        const outside = parentSize
          ? isOutsideParentSize(change.position, parentSize, draggedSizes.get(change.id))
          : false;
        setUnparentCandidatePanelId(outside ? comp.parentId : null);
      } else {
        setUnparentCandidatePanelId(null);
      }

      // The innermost container under the node's centre, as the drop resolves it; its own
      // parent is not a new target.
      const size = draggedSizes.get(change.id);
      const found = findPanelInIndex(
        index,
        absX + (size?.width ?? 0) / 2,
        absY + (size?.height ?? 0) / 2,
      );
      // A child can only move deeper inside its own group; leaving it is an explicit ungroup.
      const match =
        found &&
        found.id !== comp.parentId &&
        (!comp.parentId || isNestedIn(found.id, comp.parentId, r.components))
          ? found
          : undefined;
      // A container that refuses this node is not lit up as a target.
      const matchType = match ? r.components[match.id]?.type : undefined;
      const newTarget =
        match && (matchType === undefined || canContain(matchType, comp.type)) ? match.id : null;

      if (newTarget !== dragTargetRef.current) {
        dragTargetRef.current = newTarget;

        if (dragTargetRafRef.current !== null) {
          cancelAnimationFrame(dragTargetRafRef.current);
        }
        dragTargetRafRef.current = requestAnimationFrame(() => {
          setDragTargetPanelId(newTarget);
          dragTargetRafRef.current = null;
        });
      }
    },
    [updateNodeLayout],
  );

  const handleDimensionsChange = useCallback(
    (change: NodeChange) => {
      if (change.type !== "dimensions" || !change.dimensions) return;
      const activeDiagram = diagramRef.current;
      if (!activeDiagram) return;
      if (!canMoveNodeInSceneMode(activeDiagram, change.id)) {
        toast.error(i18n.t("versions.baseMoveBlocked"));
        return;
      }
      const r = getCachedCanvasSnapshot(activeDiagram);
      const layout = r.nodeLayouts[change.id];
      if (!layout) return;
      // A compact container is drawn at a size derived from its content, not
      // stored: writing that measurement back would overwrite its expanded
      // size and change the diagram's checksum just by opening it.
      const measured = r.components[change.id];
      if (!change.resizing && measured && isCompactContainer(measured)) return;
      // Nor is a tab's: its box is derived from the compact parent it sits on.
      if (measured && isShownAsTab(measured, r.components)) return;
      // Nor an expanded card's: the expansion passes, and the stored height is
      // the floor the card declares — written, it would never shrink back.
      if (!change.resizing && isCardExpanded(change.id)) return;
      // React Flow measures with offsetWidth/offsetHeight, which are whole
      // pixels: a node stored at 933.333 measures 933. Writing that back moved
      // the store off what the canvas draws, and every reader of the store (the
      // viewer) drew a different box. Under a pixel is the DOM rounding; a
      // resize the user drags is always written.
      if (!change.resizing && isSubPixelRemeasure(layout, change.dimensions)) return;
      pendingLayoutUpdatesRef.current.set(change.id, change.dimensions);
      if (change.resizing) {
        // A resize handle emits a change per pointer move, and each write is a
        // store `set()` that notifies every subscriber. While the handle is held
        // the canvas already shows the size (React Flow owns it locally), so the
        // store only needs the latest one every RESIZE_COMMIT_THROTTLE_MS. The
        // release (`resizing: false`) below writes whatever is left at once.
        if (layoutUpdateRafRef.current === null && resizeThrottleRef.current === null) {
          resizeThrottleRef.current = setTimeout(
            flushPendingLayoutUpdates,
            RESIZE_COMMIT_THROTTLE_MS,
          );
        }
        return;
      }
      if (resizeThrottleRef.current !== null) {
        clearTimeout(resizeThrottleRef.current);
        resizeThrottleRef.current = null;
      }
      if (layoutUpdateRafRef.current === null) {
        layoutUpdateRafRef.current = requestAnimationFrame(() => {
          flushPendingLayoutUpdates();
        });
      }
    },
    [flushPendingLayoutUpdates],
  );

  const onNodesChange: OnNodesChange = useCallback(
    (changes) => {
      const draggingIds: string[] = [];
      for (const change of changes) {
        if (change.type !== "position") continue;
        if (change.dragging) draggingIds.push(change.id);
        if (!change.dragging && draggingNodeIdsRef.current.has(change.id)) {
          dragStopPendingNodeIdsRef.current.add(change.id);
        }
      }
      // One index for the whole gesture, built from every node the gesture moves.
      if (draggingIds.length > 0) ensureGesture(draggingIds);

      changes.forEach((change) => {
        if (change.type === "position") handlePositionChange(change);
        if (change.type === "dimensions") handleDimensionsChange(change);
      });

      for (const change of changes) {
        if (change.type !== "position") continue;
        if (change.dragging) {
          draggingNodeIdsRef.current.add(change.id);
        } else {
          draggingNodeIdsRef.current.delete(change.id);
        }
      }
    },
    [handlePositionChange, handleDimensionsChange, ensureGesture],
  );

  const onNodeDragStop = useCallback(
    (event: unknown, draggedNode: Node) => {
      const nodes = nodesRef.current;
      endGesture();
      // One walk of the node list for the whole commit instead of one per node.
      const nodeMap = buildNodeMap(nodes);
      if (dragTargetRafRef.current !== null) {
        cancelAnimationFrame(dragTargetRafRef.current);
        dragTargetRafRef.current = null;
      }
      setDragTargetPanelId(null);
      dragTargetRef.current = null;
      setUnparentCandidatePanelId(null);

      const nodeType = getNodeType(draggedNode);
      draggingNodeIdsRef.current.delete(draggedNode.id);
      dragStopPendingNodeIdsRef.current.delete(draggedNode.id);
      if (isEndpointType(nodeType)) return;
      const activeDiagram = diagramRef.current;
      if (!activeDiagram) return;

      const r = getCachedCanvasSnapshot(activeDiagram);
      if (!canMoveNodeInSceneMode(activeDiagram, draggedNode.id)) return;
      const draggedComponent = r.components[draggedNode.id];
      if (
        draggedComponent &&
        (draggedComponent.locked === true || isAncestorLocked(draggedComponent, r.components))
      ) {
        return;
      }
      const components = r.components;

      /**
       * What the gesture moved — the dragged node and the selection travelling
       * with it — plus everything nested under them. None of these can be a
       * drop target: `nodes` is the list as of the last render, and drag frames
       * do not render (`publishDragFrame`), so it still holds their pre-drag
       * boxes. A panel dropped a little down and to the right landed inside its
       * own old box and was committed as its own parent, which froze the tab.
       */
      const movedThisGesture = new Set<string>([draggedNode.id]);
      for (const node of nodes) if (node.selected) movedThisGesture.add(node.id);
      const gestureChildrenIndex = buildChildrenIndex(components);
      const notADropTarget = new Set<string>(movedThisGesture);
      for (const id of movedThisGesture) {
        for (const descendant of getDescendantIdsFromIndex(id, gestureChildrenIndex)) {
          notADropTarget.add(descendant);
        }
      }

      /**
       * Whether the container under the drop takes this node. A typed
       * container that does not (a pod into a shard, say) refuses it with a
       * message, and the node lands where it would have without the container.
       */
      let refusalShown = false;
      const acceptsDrop = (containerId: string, nodeId: string): boolean => {
        const container = components[containerId];
        const node = components[nodeId];
        if (!container || !node || canContain(container.type, node.type)) return true;
        if (!refusalShown) {
          refusalShown = true;
          toast.error(
            i18n.t("containers.refusedChild", { child: node.name, container: container.name }),
          );
        }
        return false;
      };

      const draggedAbsPos = draggedNode.parentId
        ? resolveAbsolutePositionFromNodeMap(draggedNode.id, nodeMap)
        : draggedNode.position;
      const absX = draggedAbsPos.x;
      const absY = draggedAbsPos.y;

      // Alt+drag drops a reference where the node was let go; the node itself
      // is not moved (the store bumps its layout stamp, and the canvas puts it
      // back). Nothing else the gesture moved is written either.
      if (
        addSharedRef &&
        isAltDrag(event) &&
        draggedComponent &&
        canBeReferenced(draggedComponent)
      ) {
        const into = findPanelContainingPoint(
          nodes,
          absX,
          absY,
          undefined,
          r.nodeLayouts,
          components,
        );
        const intoType = into ? components[into.id]?.type : undefined;
        const nested =
          into && into.id !== draggedNode.id && intoType !== undefined
            ? canContain(intoType, COMPONENT_TYPE_SHARED_REF) &&
              !getDescendantIdsFromIndex(draggedNode.id, buildChildrenIndex(components)).has(
                into.id,
              )
            : false;
        const origin =
          into && nested
            ? resolveAbsolutePosition(into.id, into.position, components, r.nodeLayouts)
            : { x: 0, y: 0 };
        const created = addSharedRef(draggedNode.id, into && nested ? into.id : null, {
          x: absX - origin.x,
          y: absY - origin.y,
        });
        if (created) return;
      }

      type DragEntry = {
        nodeId: string;
        newParentId: string | null;
        newPosition: { x: number; y: number };
      };
      /** Every node this gesture moved, written in one transaction at the end. */
      const entries: DragEntry[] = [];

      const collectSelectedNodesDrag = () => {
        const otherSelected = nodes.filter(
          (node) =>
            node.selected && node.id !== draggedNode.id && !isEndpointType(getNodeType(node)),
        );

        for (const node of otherSelected) {
          if (!canMoveNodeInSceneMode(activeDiagram, node.id)) continue;
          const nodeComp = components[node.id];
          if (nodeComp && (nodeComp.locked === true || isAncestorLocked(nodeComp, components)))
            continue;

          const nodeAbsPos = node.parentId
            ? resolveAbsolutePositionFromNodeMap(node.id, nodeMap)
            : node.position;

          const found = findPanelContainingPoint(
            nodes,
            nodeAbsPos.x,
            nodeAbsPos.y,
            node.parentId,
            r.nodeLayouts,
            components,
            notADropTarget,
          );
          // A child stays in its group: only a container nested in its parent can take it.
          const match =
            found && (!node.parentId || isNestedIn(found.id, node.parentId, components))
              ? found
              : null;

          if (match && match.id !== node.parentId && acceptsDrop(match.id, node.id)) {
            const matchAbsPos = resolveAbsolutePosition(
              match.id,
              match.position,
              components,
              r.nodeLayouts,
            );
            entries.push({
              nodeId: node.id,
              newParentId: match.id,
              newPosition: { x: nodeAbsPos.x - matchAbsPos.x, y: nodeAbsPos.y - matchAbsPos.y },
            });
          } else {
            // Moved but kept its parent. This used to be a separate updateNodeLayout,
            // i.e. one more set() and one more full persist per node; it belongs in
            // the same transaction as the rest of the gesture.
            entries.push({
              nodeId: node.id,
              newParentId: node.parentId ?? null,
              newPosition: { x: node.position.x, y: node.position.y },
            });
          }
        }
      };

      /** Writes the gesture. One call, one set(), one history checkpoint. */
      const flush = () => {
        collectSelectedNodesDrag();
        if (entries.length > 0) batchCommitNodeDrag(entries);
      };

      const parent = draggedNode.parentId ? (nodeMap.get(draggedNode.parentId) ?? null) : null;

      if (parent) {
        const draggedDims = {
          width: draggedNode.measured?.width ?? 0,
          height: draggedNode.measured?.height ?? 0,
        };
        // Deeper into its own group: the innermost container under the node's centre that is
        // nested in the current parent — never the node itself or something it holds. Leaving
        // the group (to a sibling panel, an ancestor or the top level) is an explicit ungroup
        // (Cmd/Ctrl+Shift+G or the toolbar), never a drag; the node keeps its parent.
        const parentId = parent.id;
        const blocked = getDescendantIdsFromIndex(draggedNode.id, buildChildrenIndex(components));
        blocked.add(draggedNode.id);
        const target = findPanelContainingPoint(
          nodes.filter(
            (node) => !blocked.has(node.id) && isNestedIn(node.id, parentId, components),
          ),
          absX + draggedDims.width / 2,
          absY + draggedDims.height / 2,
          undefined,
          r.nodeLayouts,
          components,
        );
        if (target && target.id !== parentId && acceptsDrop(target.id, draggedNode.id)) {
          const targetAbsPos = resolveAbsolutePosition(
            target.id,
            target.position,
            components,
            r.nodeLayouts,
          );
          entries.push({
            nodeId: draggedNode.id,
            newParentId: target.id,
            newPosition: { x: absX - targetAbsPos.x, y: absY - targetAbsPos.y },
          });
          flush();
          return;
        }
        entries.push({
          nodeId: draggedNode.id,
          newParentId: parentId,
          newPosition: { x: draggedNode.position.x, y: draggedNode.position.y },
        });
        flush();
        return;
      }

      // Same rule as for a child: the innermost container under the node's centre.
      const rootBlocked = getDescendantIdsFromIndex(draggedNode.id, buildChildrenIndex(components));
      rootBlocked.add(draggedNode.id);
      const match = findPanelContainingPoint(
        nodes.filter((node) => !rootBlocked.has(node.id)),
        absX + (draggedNode.measured?.width ?? 0) / 2,
        absY + (draggedNode.measured?.height ?? 0) / 2,
        undefined,
        r.nodeLayouts,
        components,
        notADropTarget,
      );
      if (match && acceptsDrop(match.id, draggedNode.id)) {
        const matchAbsPos = resolveAbsolutePosition(
          match.id,
          match.position,
          components,
          r.nodeLayouts,
        );
        entries.push({
          nodeId: draggedNode.id,
          newParentId: match.id,
          newPosition: { x: absX - matchAbsPos.x, y: absY - matchAbsPos.y },
        });
      } else {
        entries.push({
          nodeId: draggedNode.id,
          newParentId: null,
          newPosition: { x: absX, y: absY },
        });
      }

      flush();
    },
    [batchCommitNodeDrag, endGesture, addSharedRef],
  );

  return { dragTargetPanelId, unparentCandidatePanelId, onNodesChange, onNodeDragStop };
}
