import { isKindActive, resolveKindPolicy } from "@/features/diagram-kinds/policy";
import { kindContextFor } from "@/features/diagram-kinds/context";
import { kindLayoutServices } from "../layout/kindLayoutServices";
import { isPanelComponent } from "@/features/diagram/model/component.guards";
import { PanelKind } from "@/features/diagram/enums";
import { useCallback, useEffect, useRef, useState } from "react";
import { useReactFlow, useStoreApi } from "@xyflow/react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { measuredSizesOf } from "../layout/applyLayout";
import { naturalCardSizes } from "../layout/naturalCardSizes";
import { useFrameDiagram } from "../focus/useFrameDiagram";
import {
  applyDiagramAutoLayout,
  planDiagramAutoLayout,
  predictKeptRoutes,
} from "../layout/autoLayoutDiagram";
import { startLayoutTransition } from "../layout/layoutTransition";
import {
  isArrangeBlockedInSession,
  SESSION_ARRANGE_MAX_ELEMENTS,
} from "../layout/sessionArrangeGuard";
import { useCollabStore } from "@/features/collaboration/store/collab.store";
import { placeIncrementally } from "../layout/incrementalPlacement";
import { effectiveLayoutGaps } from "../layout/layoutEngine";
import { getCachedCanvasSnapshot } from "@/features/diagram/utils/snapshot-cache";
import { useDiagramActions, useDiagramStore } from "@/features/diagram";
import type {
  Component,
  Connection,
  DiagramDirection,
  DiagramLayoutSettings,
  EdgeLayout,
  NodeLayout,
} from "@/features/diagram";
import type { Node } from "@xyflow/react";

export interface AutoLayoutRunOptions {
  /**
   * Arrange with these settings instead of the diagram's, and store them in the
   * same undo step — what a change in the Arrange menu does.
   */
  settings?: DiagramLayoutSettings;
  /**
   * Arrange along this axis instead of the diagram's, and store it in the same
   * undo step — switching the reading direction (ADR-0013).
   */
  direction?: DiagramDirection;
  /**
   * "Rearrange everything": redraw every route too, hand-drawn ones included. Absent, the routes
   * the author drew stay where both of their ends stay (`keepManualRoutes`).
   */
  rearrangeAll?: boolean;
}

export function useAutoLayout() {
  const { t } = useTranslation();
  const { getNodes } = useReactFlow();
  const frameDiagram = useFrameDiagram();
  const reactFlowStore = useStoreApi();
  const { applyAutoLayout } = useDiagramActions();
  const [isRunning, setIsRunning] = useState(false);
  const endTransitionRef = useRef<() => void>();

  useEffect(() => () => endTransitionRef.current?.(), []);

  // Keep a ref to the latest runAutoLayout for recursive calls
  const runAutoLayoutRef =
    useRef<
      (
        components: Record<string, Component>,
        connections: Connection[],
        nodeLayouts: Record<string, NodeLayout>,
        measuredNodes?: Node[],
        options?: AutoLayoutRunOptions,
      ) => Promise<void>
    >();

  const runAutoLayout = useCallback(
    async (
      components: Record<string, Component>,
      connections: Connection[],
      nodeLayouts: Record<string, NodeLayout>,
      measuredNodes?: Node[],
      options: AutoLayoutRunOptions = {},
    ) => {
      if (isRunning) return;
      if (isArrangeBlockedInSession(components, useCollabStore.getState().session !== null)) {
        toast.info(t("autoLayout.blockedInSession", { max: SESSION_ARRANGE_MAX_ELEMENTS }));
        return;
      }

      // Use provided measured nodes or get fresh nodes from React Flow
      const nodesToUse = measuredNodes ?? getNodes();

      // Check if nodes have measured dimensions; if not, wait for them
      const hasMeasuredDimensions = nodesToUse.some(
        (n) => n.measured?.width !== undefined && n.measured?.height !== undefined,
      );

      if (!hasMeasuredDimensions) {
        // Retry after a short delay to allow nodes to measure
        requestAnimationFrame(() => {
          runAutoLayoutRef.current?.(components, connections, nodeLayouts, getNodes(), options);
        });
        return;
      }

      setIsRunning(true);
      try {
        const store = useDiagramStore.getState();
        const active = store.activeDiagramId ? store.diagrams[store.activeDiagramId] : undefined;
        // A scene adds and removes elements through its own diff; references are
        // made on the base diagram only, and a scene is laid out as it is.
        const inScene = !!active?.activeVersionId && !!active.versions?.[active.activeVersionId];
        const writeSettings = options.settings !== undefined;
        const writeDirection = options.direction !== undefined;
        const direction = options.direction ?? active?.direction;
        const settings = writeSettings ? options.settings : active?.layoutSettings;
        const startedOn = arrangedState(store);

        // A diagram whose kind arranges it (ADR-0014): the deliberate Arrange, a density change
        // and a direction switch run the kind's arrangement, as one undo step.
        const kindPolicy = resolveKindPolicy(active);
        if (active && isKindActive(kindPolicy) && kindPolicy.descriptor.arrange) {
          const { direction: _direction, layoutSettings: _settings, ...rest } = active;
          const target = {
            ...rest,
            ...(direction === "TB" && { direction: "TB" as const }),
            ...(settings && { layoutSettings: settings }),
          };
          const { layouts } = await kindPolicy.descriptor.arrange(
            target,
            kindContextFor(target),
            kindLayoutServices(settings, Object.fromEntries(measuredSizesOf(nodesToUse))),
          );
          if (!sameArrangedState(startedOn, arrangedState(useDiagramStore.getState()))) {
            toast.info(t("autoLayout.discardedChanged"));
            return;
          }
          endTransitionRef.current = startLayoutTransition(reactFlowStore.getState().domNode);
          applyAutoLayout(layouts, undefined, {
            ...(writeSettings && settings ? { layoutSettings: settings } : {}),
            ...(writeDirection && direction ? { direction } : {}),
          });
          if (writeDirection) {
            const lanes = Object.values(getCachedCanvasSnapshot(target).components).filter(
              (c) =>
                isPanelComponent(c) && c.panelKind === PanelKind.Swimlane && c.parentId === null,
            );
            const orientation =
              direction === "TB" ? ("vertical" as const) : ("horizontal" as const);
            useDiagramStore
              .getState()
              .applyKindEdit(
                { laneOrientation: lanes.map((lane) => ({ id: lane.id, orientation })) },
                { history: false },
              );
          }
          requestAnimationFrame(() => void frameDiagram({ duration: 400, padding: 0.2 }));
          toast.success(t("autoLayout.applied"));
          return;
        }
        // The same plan the assistant and generation run (`autoLayoutDiagram.ts`),
        // with the sizes React Flow measured.
        const domNode = reactFlowStore.getState().domNode;
        const plan = await planDiagramAutoLayout({
          components,
          connections,
          nodeLayouts,
          measured: measuredSizesOf(nodesToUse),
          ...(domNode ? { natural: naturalCardSizes(domNode) } : {}),
          autoRefs: !inScene,
          ...(settings ? { settings } : {}),
          ...(direction ? { direction } : {}),
        });
        const { groups } = plan;

        // ELK runs in a worker, so the page stays live while it plans: the plan
        // is only for the diagram, scene and structure it was made from.
        if (!sameArrangedState(startedOn, arrangedState(useDiagramStore.getState()))) {
          toast.info(t("autoLayout.discardedChanged"));
          return;
        }

        if (plan.result.boxes.size === 0) {
          toast.info(t("autoLayout.nothingToLayout"));
          return;
        }

        const diagramId = useDiagramStore.getState().activeDiagramId;
        const manualBefore = diagramId
          ? countManualRoutes(useDiagramStore.getState().diagrams[diagramId])
          : 0;
        const willKeep =
          diagramId && !options.rearrangeAll
            ? predictKeptRoutes(plan, useDiagramStore.getState().diagrams[diagramId]).size
            : 0;
        const willRedraw = options.rearrangeAll ? 0 : manualBefore - willKeep;

        const commit = () => {
          // The plan is for the diagram it was made from; a change since then voids it.
          if (!sameArrangedState(startedOn, arrangedState(useDiagramStore.getState()))) {
            toast.info(t("autoLayout.discardedChanged"));
            return;
          }
          applyPlan();
        };
        const applyPlan = () => {
          endTransitionRef.current = startLayoutTransition(reactFlowStore.getState().domNode);
          let keptManual = 0;
          if (diagramId !== null) {
            keptManual = applyDiagramAutoLayout(plan, diagramId, {
              writeSettings,
              writeDirection,
              keepManual: !options.rearrangeAll,
            });
          } else applyAutoLayout(plan.layouts, plan.autoRefs);
          const redrawnManual = manualBefore - keptManual;
          requestAnimationFrame(() => {
            void frameDiagram({ duration: 400, padding: 0.2 });
          });
          const stats = plan.ruleRefStats;
          toast.success(
            groups.length === 0
              ? t("autoLayout.applied")
              : stats
                ? t("autoLayout.appliedWithRuleRefs", { count: groups.length })
                : t("autoLayout.appliedWithRefs", { count: groups.length }),
            {
              // One undo step covers the positions, the references and the routes.
              action: {
                label: t("autoLayout.undo"),
                onClick: () => useDiagramStore.getState().undo(),
              },
              description:
                [
                  keptManual > 0 && t("autoLayout.manualKept", { count: keptManual }),
                  redrawnManual > 0 && t("autoLayout.manualRedrawn", { count: redrawnManual }),
                  // What the reading rules did, so a large diagram says how it was untangled.
                  stats &&
                    stats.backEdges > 0 &&
                    t("autoLayout.ruleRefsSummary", {
                      count: stats.backEdges,
                      neighbor: stats.neighborBackEdges,
                      moved: stats.movedEdges,
                      kept: stats.keptOnOriginal,
                    }),
                  stats &&
                    stats.forwardMovedEdges > 0 &&
                    t("autoLayout.ruleRefsForward", { count: stats.forwardMovedEdges }),
                ]
                  .filter(Boolean)
                  .join(" ") || undefined,
            },
          );
        };

        // Hand-drawn routes this arrangement would redraw: say so before doing it.
        if (willRedraw > 0) {
          toast.warning(t("autoLayout.confirmRedraw", { count: willRedraw }), {
            duration: 15000,
            action: { label: t("autoLayout.confirmRedrawAction"), onClick: commit },
            cancel: { label: t("autoLayout.confirmRedrawCancel"), onClick: () => {} },
          });
          return;
        }
        applyPlan();
      } catch (err) {
        console.error("[autoLayout] ELK error", err);
        toast.error(t("autoLayout.error"));
      } finally {
        setIsRunning(false);
      }
    },
    [isRunning, applyAutoLayout, frameDiagram, getNodes, reactFlowStore, t],
  );

  // Keep ref in sync with the callback
  useEffect(() => {
    runAutoLayoutRef.current = runAutoLayout;
  }, [runAutoLayout]);

  /**
   * The automatic mode's run: places only `dirtyIds` next to what they connect
   * to (`placeIncrementally`) and leaves the rest of the diagram alone. It joins
   * the undo step of the edit that caused it, keeps the viewport, and says
   * nothing.
   */
  const placeTouched = useCallback(
    (dirtyIds: readonly string[], labelled: boolean) => {
      const state = useDiagramStore.getState();
      const diagram = state.activeDiagramId ? state.diagrams[state.activeDiagramId] : undefined;
      if (!diagram) return;
      const resolved = getCachedCanvasSnapshot(diagram);
      const gaps = effectiveLayoutGaps(diagram.layoutSettings, labelled);
      const placements = placeIncrementally({
        components: resolved.components,
        connections: resolved.connections,
        nodeLayouts: resolved.nodeLayouts,
        measured: measuredSizesOf(getNodes()),
        dirtyIds,
        columnGap: gaps.layerGap,
        rowGap: Math.round(gaps.nodeGap / 2),
        ...(diagram.direction && { direction: diagram.direction }),
      });
      if (placements.length === 0) return;

      endTransitionRef.current = startLayoutTransition(reactFlowStore.getState().domNode);
      state.applyAutoLayout(placements, undefined, { history: false });
      // A placed element's stored routes were drawn for where it was.
      const placedIds = new Set(placements.map((placement) => placement.elementId));
      for (const connection of Object.values(resolved.connections)) {
        if (placedIds.has(connection.sourceId) || placedIds.has(connection.targetId)) {
          state.resetEdgeControlPoints(diagram.id, connection.id, { history: false });
        }
      }
    },
    [getNodes, reactFlowStore],
  );

  return { runAutoLayout, placeTouched, isRunning };
}

/** How many routes the author drew by hand and the diagram still holds. */
function countManualRoutes(diagram: { edgeLayouts: Record<string, EdgeLayout> } | undefined) {
  return Object.values(diagram?.edgeLayouts ?? {}).filter(
    (layout) => layout.manual && layout.points?.length,
  ).length;
}

type DiagramStoreState = ReturnType<typeof useDiagramStore.getState>;

/**
 * What a whole-diagram plan is made from: the open diagram, its scene and
 * their structure (components and connections). Positions are not part of it:
 * a node moved while the plan ran is placed by the plan, as arranging does.
 */
function arrangedState(state: DiagramStoreState) {
  const id = state.activeDiagramId;
  const diagram = id ? state.diagrams[id] : undefined;
  const versionId = diagram?.activeVersionId ?? null;
  return {
    id,
    snapshot: diagram?.snapshot,
    versionId,
    version: versionId ? diagram?.versions?.[versionId] : undefined,
  };
}

function sameArrangedState(
  a: ReturnType<typeof arrangedState>,
  b: ReturnType<typeof arrangedState>,
): boolean {
  return (
    a.id === b.id &&
    a.snapshot === b.snapshot &&
    a.versionId === b.versionId &&
    a.version === b.version
  );
}
