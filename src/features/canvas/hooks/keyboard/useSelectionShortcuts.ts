import { useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type { ReactFlowInstance } from "@xyflow/react";
import type { Diagram, DiagramModel } from "@/features/diagram";
import { nextSelectAllScope, type SelectAllScope } from "../../selection/selectAllScope";
import { useCanvasSelectionStore } from "../useCanvasSelectionStore";
import { goBackInFocusTrail } from "../../focus/focusComponents";
import { useFocusTrailStore } from "../../focus/focusTrail.store";
import {
  isModKeyPressed,
  keyMatchesLetter,
  keyIs,
  keyIsOneOf,
  getSelectedNodes,
  KEY,
  type KeyHandler,
} from "./helpers";

interface UseSelectionShortcutsParams {
  diagram: Diagram | DiagramModel | null | undefined;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  reactFlowInstance: ReactFlowInstance;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedNodeIds: (ids: Set<string> | ((prev: Set<string>) => Set<string>)) => void;
  setSelectedEdgeId: (id: string | null) => void;
  setContextMenu: (v: null) => void;
  clearClipboard: () => void;
  /** Clears the connection highlight a selected edge lights up (edge + both ends). */
  clearHighlight?: () => void;
  removeElements: (nodeIds: string[], edgeIds: string[]) => void;
  /**
   * Phase 4 — decision #5: Esc layered precedence, layer 1.
   * Returns true if there was an in-flight gesture to cancel.
   * Supplied by the pointer funnel owner (typically the canvas controller).
   */
  cancelInFlightGesture?: () => boolean;
  /**
   * Phase 4 — decision #5: Esc layered precedence, layer 2.
   * Returns true if a transient mode (focus/compare/flow playback) was
   * actually exited. The keyboard handler calls each in turn and stops at
   * the first that reports a change.
   */
  onExitFlowPlayback?: () => boolean;
  onExitFocusMode?: () => boolean;
  onExitCompareMode?: () => boolean;
}

export function useSelectionShortcuts({
  diagram,
  selectedNodeId,
  selectedEdgeId,
  reactFlowInstance,
  setSelectedNodeId,
  setSelectedNodeIds,
  setSelectedEdgeId,
  setContextMenu,
  clearClipboard,
  clearHighlight,
  removeElements,
  cancelInFlightGesture,
  onExitFlowPlayback,
  onExitFocusMode,
  onExitCompareMode,
}: UseSelectionShortcutsParams): KeyHandler {
  const { t } = useTranslation();
  const lastSelectAllRef = useRef<{ scope: SelectAllScope; at: number } | null>(null);
  return useCallback(
    (e: KeyboardEvent): boolean => {
      if (!diagram) return false;
      const mod = isModKeyPressed(e);

      if (keyIs(e, KEY.ESCAPE)) {
        e.preventDefault();
        // Layer 1 — cancel in-progress gesture (decision #5).
        if (cancelInFlightGesture?.()) return true;
        // Layer 2 — exit transient mode. Each handler returns true only if
        // it actually exited something; otherwise the next layer runs.
        if (onExitCompareMode?.()) return true;
        if (onExitFlowPlayback?.()) return true;
        if (onExitFocusMode?.()) return true;
        // Layer 3 — clear selection. The store is the only source of `selected`
        // (see useLocalNodes); writing it into React Flow as well queues a
        // `replace` that lands after the store render and restores the node's
        // previous data, so the node kept its selection ring.
        clearClipboard();
        clearHighlight?.();
        setSelectedNodeId(null);
        setSelectedNodeIds(new Set());
        setSelectedEdgeId(null);
        setContextMenu(null);
        return true;
      }

      // Alt+← goes back along the focus trail (after "go to" jumps from the inspector).
      if (e.altKey && !mod && !e.shiftKey && e.key === "ArrowLeft") {
        if (useFocusTrailStore.getState().entries.length === 0) return false;
        e.preventDefault();
        return goBackInFocusTrail(reactFlowInstance, {
          setSelectedNodeId,
          setSelectedNodeIds,
          setSelectedEdgeId,
        });
      }

      if (mod && keyMatchesLetter(e, KEY.A)) {
        e.preventDefault();
        // Consecutive presses cycle the scope: all → only nodes → only edges → all.
        const nodeIds = reactFlowInstance
          .getNodes()
          .filter((n) => !n.hidden && n.selectable !== false)
          .map((n) => n.id);
        const edgeIds = reactFlowInstance
          .getEdges()
          .filter((edge) => !edge.hidden)
          .map((edge) => edge.id);
        const now = Date.now();
        const last = lastSelectAllRef.current;
        const scope = nextSelectAllScope(last?.scope ?? null, last ? now - last.at : 0, {
          hasNodes: nodeIds.length > 0,
          hasEdges: edgeIds.length > 0,
        });
        lastSelectAllRef.current = { scope, at: now };
        const pickedNodes = scope === "edges" ? [] : nodeIds;
        const pickedEdges = scope === "nodes" ? [] : edgeIds;
        setSelectedNodeIds(new Set(pickedNodes));
        setSelectedNodeId(pickedNodes[0] ?? null);
        useCanvasSelectionStore.getState().setSelectedEdgeIds(new Set(pickedEdges));
        toast.info(t(`selectAll.scope.${scope}`), { id: "select-all-scope", duration: 1500 });
        return true;
      }

      if (keyIsOneOf(e, [KEY.DELETE, KEY.BACKSPACE])) {
        e.preventDefault();
        const selected = getSelectedNodes(reactFlowInstance, selectedNodeId);
        // Every selected edge goes with the nodes, as one step.
        const edgeIds = [...useCanvasSelectionStore.getState().selectedEdgeIds];
        if (selectedEdgeId && !edgeIds.includes(selectedEdgeId)) edgeIds.push(selectedEdgeId);
        if (selected.length > 0 || edgeIds.length > 0) {
          removeElements(
            selected.map((n) => n.id),
            edgeIds,
          );
        }
        if (selected.length > 0) {
          setSelectedNodeId(null);
          setSelectedNodeIds(new Set());
        }
        if (edgeIds.length > 0) {
          setSelectedEdgeId(null);
        }
        return true;
      }

      return false;
    },
    [
      diagram,
      selectedNodeId,
      selectedEdgeId,
      reactFlowInstance,
      setSelectedNodeId,
      setSelectedNodeIds,
      setSelectedEdgeId,
      setContextMenu,
      clearClipboard,
      clearHighlight,
      removeElements,
      cancelInFlightGesture,
      onExitFlowPlayback,
      onExitFocusMode,
      onExitCompareMode,
      t,
    ],
  );
}
