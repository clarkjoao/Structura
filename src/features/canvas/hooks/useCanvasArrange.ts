import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type { ReactFlowInstance } from "@xyflow/react";
import type {
  Diagram,
  DiagramLayoutSettings,
  DiagramModel,
  useConnections,
  useResolvedComponents,
  useResolvedNodeLayouts,
} from "@/features/diagram";
import { useDiagramStore } from "@/features/diagram";
import { planReroute } from "../layout/rerouteEdges";
import { edgeLabelBox } from "../layout/edgeLabelBox";
import { useAutoLayout, type AutoLayoutRunOptions } from "./useAutoLayout";

/**
 * Arrange for the editor canvas: the run over the measured nodes, its two
 * menu entry points, and whether the layout reserves room for edge labels.
 */
export function useCanvasArrange({
  diagram,
  reactFlowInstance,
  resolvedComponents,
  resolvedConnections,
  resolvedNodeLayouts,
}: {
  diagram: Diagram | DiagramModel | null | undefined;
  reactFlowInstance: ReactFlowInstance;
  resolvedComponents: ReturnType<typeof useResolvedComponents>;
  resolvedConnections: ReturnType<typeof useConnections>;
  resolvedNodeLayouts: ReturnType<typeof useResolvedNodeLayouts>;
}) {
  const { runAutoLayout, placeTouched, isRunning: isAutoLayoutRunning } = useAutoLayout();
  /**
   * Arranges the diagram. With `settings`, arranges with those instead of the
   * diagram's and stores them in the same undo step (the Arrange menu).
   */
  const arrange = useCallback(
    async (options: AutoLayoutRunOptions = {}) => {
      if (!diagram) return;
      const measuredNodes = reactFlowInstance.getNodes();
      await runAutoLayout(
        resolvedComponents,
        Object.values(resolvedConnections),
        resolvedNodeLayouts,
        measuredNodes,
        options,
      );
    },
    [
      diagram,
      runAutoLayout,
      resolvedComponents,
      resolvedConnections,
      resolvedNodeLayouts,
      reactFlowInstance,
    ],
  );
  const handleAutoLayout = useCallback(() => void arrange(), [arrange]);
  const { t } = useTranslation();
  /**
   * Redraws the selected edges (all of them when none is selected) without moving an element:
   * each node side's slots are reordered by where the other ends sit, and the routes are cleared.
   * One undo step.
   */
  const handleRerouteEdges = useCallback(() => {
    const state = useDiagramStore.getState();
    const diagramId = state.activeDiagramId;
    if (!diagram || !diagramId) return;
    const selected = reactFlowInstance
      .getEdges()
      .filter((edge) => edge.selected)
      .map((edge) => edge.id);
    const plan = planReroute({
      components: resolvedComponents,
      connections: Object.values(resolvedConnections),
      nodeLayouts: resolvedNodeLayouts,
      ...(diagram.direction && { direction: diagram.direction }),
      ...(selected.length > 0 && { connectionIds: new Set(selected) }),
    });
    if (plan.rerouted === 0) return;
    state.applyLayoutEdges(diagramId, { ...plan.effects, checkpoint: true });
    toast.success(t("autoLayout.rerouted", { count: plan.rerouted }), {
      action: { label: t("autoLayout.undo"), onClick: () => useDiagramStore.getState().undo() },
    });
  }, [diagram, reactFlowInstance, resolvedComponents, resolvedConnections, resolvedNodeLayouts, t]);
  const handleArrangeWithSettings = useCallback(
    (settings: DiagramLayoutSettings) => void arrange({ settings }),
    [arrange],
  );
  /** Whether the layout reserves room for edge labels, which picks its tuned layer gap. */
  const arrangeLabelled = useMemo(
    () =>
      Object.values(resolvedConnections).some(
        (connection) => edgeLabelBox(connection.label, connection.technology) !== undefined,
      ),
    [resolvedConnections],
  );
  return {
    arrange,
    handleAutoLayout,
    handleRerouteEdges,
    handleArrangeWithSettings,
    arrangeLabelled,
    placeTouched,
    isAutoLayoutRunning,
  };
}
