import { SharedLayer } from "@/features/canvas/shared/SharedLayer";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useStoreApi, type Edge, type Node } from "@xyflow/react";
import type { Diagram } from "@/features/diagram/model";
import {
  EMPTY_READER_CATALOG,
  buildFlowOutline,
  resolveVersionSnapshot,
  type ReaderCatalog,
} from "@/features/diagram/utils";
import {
  DiagramControls,
  DiagramFlowProvider,
  DiagramSurface,
  readPolicy,
  useDiagramFlow,
  useReadDiagramFlow,
  withReaderFocus,
  type ReadDiagramRoutePlay,
} from "@/features/canvas/core";
import { HandleHighlightProvider } from "@/features/canvas/contexts/HandleHighlightContext";
import { EdgeLabelRevealProvider } from "@/features/canvas/contexts/EdgeLabelRevealContext";
import { useCanvasHighlight } from "@/features/canvas/hooks/useCanvasHighlight";
import {
  EMPTY_FLOW_HIGHLIGHT,
  FlowReadingRail,
  buildFlowBadges,
  buildFlowHighlight,
  compactContainerIdsOf,
  useFlowModePlayback,
  useFlowReadingKeys,
  useFrameReadStep,
  type FlowMode,
} from "@/features/canvas/flow/reader";
import { useNodeTypes } from "@/features/canvas/nodes/node-types";
import CanvasSearch from "@/features/canvas/toolbar/CanvasSearch";
import { frameComponents, frameUnlessInView } from "@/features/canvas/focus/focusComponents";
import { KEY, keyMatchesLetter } from "@/lib/core/keyboard";
import { framingSignature } from "./framing";
import { ViewerKindOverlay } from "./ViewerKindOverlay";
import { frameDiagram } from "@/features/canvas/focus/frameDiagram";
import { FIT_VIEW_OPTIONS_READ } from "@/features/canvas/core/reactFlowBaseConfig";
import { kindOverlayFor } from "@/features/diagram-kinds/overlay";
import { OpenInStructuraButton } from "./OpenInStructuraButton";
import {
  ViewerLegendOverlay,
  type LegendHostMode,
  type LegendSurface,
} from "./ViewerLegendOverlay";
import { legendOfView } from "@/features/canvas/core/legendNode";
import { edgeSignature, isLegendEmpty } from "@/features/diagram/utils/legend";
import { iconLookupForDiagram } from "../icons/diagramIconLookup";
import { ViewerSidePanels, VIEWER_RAIL_WIDTH, type ViewerPanelId } from "./ViewerSidePanels";
import type { ViewerElementRef } from "./viewerElementRef";
import { ELEMENT_PANEL_DEFAULT_WIDTH } from "@/features/canvas/preferences/element-panel-width";
import { CanvasThemeProvider } from "@/lib/theme/CanvasThemeProvider";
import { type CanvasTheme } from "@/lib/theme/canvasTheme";
import { ViewerI18nProvider } from "../i18n/viewerI18n";
import { FocusTrail } from "@/features/canvas/focus/focusTrail.store";
import { ReferencesTab } from "@/features/canvas/selection-actions/referencesTab.store";
import { SharedReveal } from "@/features/canvas/shared/useSharedRevealStore";
import "./ViewerCanvas.css";

/** Stable identity, so the reading memo is not rebuilt on every render. */
const EMPTY_HISTORY: string[] = [];
const NO_NODE_IDS: Set<string> = new Set();

/** The rail's own width, which the canvas beside it has to leave room for. */
const RAIL_W = 392;

interface ViewerCanvasProps {
  diagram: Diagram;
  /**
   * The language of the viewer's own text (`en`, `pt-BR`; `pt…` and `en…` tags resolve). The
   * viewer has its own translator and never reads the host's; without this, the page's language.
   */
  locale?: string;
  /** The colours the canvas draws in; the host's, never read from the page. Light by default. */
  theme?: CanvasTheme;
  /**
   * The names the diagram shows but does not hold — its services' and linked
   * diagrams'. From the link's payload, or the reader's own store. Without it a
   * card loses two rows and no longer matches the box the layout drew around it.
   */
  catalog?: ReaderCatalog;
  offsetTop?: number;
  showOpenInStructuraButton?: boolean;
  /**
   * The script the link asked to open on, if it named one.
   *
   * Checked against the diagram that arrived rather than trusted: a link kept
   * after its script was deleted names something that is not there, and the
   * honest outcome is the diagram with its own list, not a reading of nothing.
   *
   * Skipped entirely under `previewMode` — the editor preview shows the
   * diagram framed on the script's first step, not the rail that reads it,
   * because the rail belongs to the reader, not the author.
   */
  initialFlowId?: string | null;
  /**
   * Editor preview: show the diagram framed on the named flow's first step,
   * with the flow's numbering on the canvas — but no reader rail, no advance
   * controls. The author is choosing which flow this scene points at, not
   * playing through it. The rail belongs to the player; here it would be in
   * the way of the diagram it is supposed to explain.
   */
  previewMode?: boolean;
  /** When `previewMode` is on, the flow to frame the preview on. */
  previewFlowId?: string | null;
  /**
   * Forward was pressed with nowhere left to go inside this diagram.
   *
   * The viewer reports its edge and does nothing else — it is used by the
   * share route, where there is no "next". Deciding what lies beyond the end of a script is
   * the host's business, never the canvas's.
   *
   * Not fired at a branch point: a step waiting on a choice also has no next
   * step, but it is a choice the reader has not made, not an ending.
   */
  onReachedFlowEnd?: () => void;
  /** Back was pressed at the entry step. Same contract as above, mirrored. */
  onReachedFlowStart?: () => void;
  /**
   * The reading stays on the flow the link named, and the rail offers no way
   * to another one.
   *
   * For a host that decides which flow is being read, because swapping
   * underneath it would leave the host tracking a reading nobody is on, and
   * reaching the end of the substituted flow would report an ending the reader
   * never finished.
   */
  lockedToInitialFlow?: boolean;
  /** Ctrl/Cmd+F opens a search of the diagram's elements; picking one brings it into view. */
  searchable?: boolean;
  /** Opens the search when it changes — for hosts that own the shortcut (a VSCode keybinding). */
  searchRequest?: number;
  /**
   * Elements to bring into view — what a host just changed. A new `token` frames them again,
   * so the same ids can be focused twice.
   */
  focus?: { ids: readonly string[]; token: number } | null;
  /** A click on an element — for a host that shows where the element comes from. */
  onElementClick?: (element: ViewerElementRef) => void;
  /** A double-click on an element — for a host that opens what the element stands for. */
  onElementDoubleClick?: (element: ViewerElementRef) => void;
  /**
   * An element the host points at (null: none): lit as a click would light it, and brought into
   * view when it is not. A new `token` points again.
   */
  select?: { element: ViewerElementRef | null; token: number } | null;
  /** Where the viewer is shown: a shared link starts its legend open, an embed collapsed. */
  legendSurface?: LegendSurface;
  /** The embed host's legend mode, when it set one (`STRUCTURA_LEGEND`). */
  legendHostMode?: LegendHostMode;
  /**
   * The editor's panel rail, read-only: an Inspector beside the canvas that shows the clicked
   * element, connection or the diagram itself. Off by default (embeds, the editor's scene
   * preview); the shared link and `/viewer` turn it on.
   */
  sidePanels?: boolean;
}

/** Under this much canvas the inspector opens over it instead of squeezing it. */
const MIN_CANVAS_WIDTH = 320;

export type { ViewerElementRef };

/** The legend's highlight: one signature's edges lit, every other edge dimmed. */
function withLegendHighlight(
  edges: Edge[],
  signatureByEdgeId: ReadonlyMap<string, string>,
  key: string,
): Edge[] {
  return edges.map((edge) => {
    const mark = signatureByEdgeId.get(edge.id) === key ? "legend-hit" : "legend-dim";
    return { ...edge, className: `${edge.className ?? ""} ${mark}`.trim() };
  });
}

const ViewerCanvasContent = ({
  diagram,
  catalog = EMPTY_READER_CATALOG,
  offsetTop = 0,
  showOpenInStructuraButton = true,
  initialFlowId = null,
  previewMode = false,
  previewFlowId = null,
  onReachedFlowEnd,
  onReachedFlowStart,
  lockedToInitialFlow = false,
  searchable = false,
  searchRequest = 0,
  focus = null,
  onElementClick,
  onElementDoubleClick,
  select = null,
  legendSurface = "share",
  legendHostMode,
  sidePanels = false,
}: ViewerCanvasProps) => {
  const flows = useMemo(() => Object.values(diagram.snapshot.flows ?? {}), [diagram]);

  /**
   * The reading, held here rather than in the editor's store: the viewer has
   * no store, and this is the same state machine the editor drives.
   *
   * Under `previewMode` there is no reading at all — the diagram is shown in
   * bulk, framed on the entry step, the way a share link that has not picked
   * a flow yet shows it.
   */
  const [mode, setMode] = useState<FlowMode>({ kind: "idle" });
  const playback = useFlowModePlayback(mode, setMode);
  const playing = mode.kind === "playing" ? mode : null;
  const readingFlow = playing?.flow ?? null;

  /**
   * What the canvas shows of the reading: the numbers, and where the reader
   * is. Null while nothing is open, and then the canvas carries no numbers —
   * the open script is what numbers it.
   *
   * Under `previewMode`, the entry step of the previewed flow gets the badge
   * set so the author can see which flow this scene names.
   */
  const previewFlow = useMemo(() => {
    if (!previewMode || !previewFlowId) return null;
    return flows.find((f) => f.id === previewFlowId) ?? null;
  }, [previewMode, previewFlowId, flows]);
  const previewEntryStepId = useMemo(() => {
    if (!previewFlow) return null;
    if (previewFlow.entryStepId) return previewFlow.entryStepId;
    const firstStep = Object.values(previewFlow.steps ?? {})[0];
    return firstStep?.id ?? null;
  }, [previewFlow]);

  // Steps on children of compact containers are drawn on the container, in
  // the scene the link draws.
  const visibility = useMemo(() => {
    const { components } = resolveVersionSnapshot(diagram, diagram.activeVersionId ?? null);
    return { components, compactIds: compactContainerIdsOf(components) };
  }, [diagram]);

  const reading = useMemo(() => {
    if (previewMode && previewFlow) {
      // Show the previewed flow's numbering with the entry step active, but
      // no advance state — the author is selecting, not playing.
      if (!previewEntryStepId) return null;
      return {
        badges: buildFlowBadges(previewFlow, buildFlowOutline(previewFlow).rows),
        highlight: buildFlowHighlight(previewFlow, previewEntryStepId, [], visibility),
      };
    }
    if (!readingFlow) return null;
    const rows = buildFlowOutline(readingFlow).rows;
    return {
      badges: rows.length > 0 ? buildFlowBadges(readingFlow, rows) : null,
      highlight: playing?.currentStepId
        ? buildFlowHighlight(readingFlow, playing.currentStepId, playing.history, visibility)
        : EMPTY_FLOW_HIGHLIGHT,
    };
  }, [
    previewMode,
    previewFlow,
    previewEntryStepId,
    readingFlow,
    playing?.currentStepId,
    playing?.history,
    visibility,
  ]);

  /**
   * Starting a script from whatever the reader clicked.
   *
   * `play` only moves out of idle, so a route chosen while a script is already
   * open would otherwise do nothing at all — which is the one thing a reader
   * comparing two scripts would try.
   *
   * Held in a ref and handed out as a stable callback on purpose. It is built
   * into the data of every node, and the playback slice it closes over changes
   * identity on every step of a reading — so a plain `useCallback` rebuilt the
   * whole node array as the reader advanced, and React Flow answered by
   * re-measuring every node, blanking them for a frame each time.
   */
  const startRef = useRef<(flowId: string) => void>(() => {});
  startRef.current = (flowId: string) => {
    const target = flows.find((flow) => flow.id === flowId);
    if (!target) return;
    if (mode.kind === "playing") playback.switchFlow(target);
    else playback.play(target);
  };
  const startFlow = useCallback((flowId: string) => startRef.current(flowId), []);
  const nodeTypes = useNodeTypes();
  const iconLookup = useMemo(() => iconLookupForDiagram(diagram), [diagram]);
  const routePlay = useMemo<ReadDiagramRoutePlay>(() => ({ onPlayFlow: startFlow }), [startFlow]);

  /**
   * Click-to-focus on the shared canvas: expand a node's description, or
   * highlight an edge and its ends — same HandleHighlight path as the editor.
   */
  const { highlightedConnectionIds, highlightedNodeIds, setHighlight, clearHighlight } =
    useCanvasHighlight();
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);

  /**
   * What the inspector shows: the last element or connection clicked, nothing for the diagram's
   * own panel. The folded state and width are the viewer's own — the editor's preferences are
   * not a reader's to change.
   */
  const [selected, setSelected] = useState<ViewerElementRef | null>(null);
  const [openPanel, setOpenPanel] = useState<ViewerPanelId | null>(null);
  const [panelWidth, setPanelWidth] = useState(ELEMENT_PANEL_DEFAULT_WIDTH);
  const selectedRef = useRef<ViewerElementRef | null>(null);
  selectedRef.current = selected;
  /** Points the inspector at an element, opening it: the reader asked to see it. */
  const pointInspector = useCallback(
    (element: ViewerElementRef | null) => {
      if (!sidePanels) return;
      setSelected(element);
      if (element) setOpenPanel("inspector");
    },
    [sidePanels],
  );
  const focusTrail = FocusTrail.useApi();
  // The trail is the reader's own memory of "go to" jumps; it does not outlive this viewer.
  useEffect(() => () => focusTrail.getState().clear(), [focusTrail]);

  const handleNodeClick = useCallback(
    (_: MouseEvent, node: Node) => {
      clearHighlight();
      pointInspector({ kind: "component", id: node.id });
      focusTrail.getState().clear();
      setFocusedNodeId((prev) => (prev === node.id ? null : node.id));
      onElementClick?.({ kind: "component", id: node.id });
    },
    [clearHighlight, focusTrail, onElementClick, pointInspector],
  );

  const handleNodeDoubleClick = useCallback(
    (_: MouseEvent, node: Node) => onElementDoubleClick?.({ kind: "component", id: node.id }),
    [onElementDoubleClick],
  );

  const handleEdgeClick = useCallback(
    (_: MouseEvent, edge: Edge) => {
      setFocusedNodeId(null);
      pointInspector({ kind: "connection", id: edge.id });
      focusTrail.getState().clear();
      onElementClick?.({ kind: "connection", id: edge.id });
      if (highlightedConnectionIds.size === 1 && highlightedConnectionIds.has(edge.id)) {
        clearHighlight();
        return;
      }
      setHighlight(edge.id, [edge.source, edge.target]);
    },
    [
      highlightedConnectionIds,
      setHighlight,
      clearHighlight,
      focusTrail,
      onElementClick,
      pointInspector,
    ],
  );

  const handlePaneClick = useCallback(() => {
    setFocusedNodeId(null);
    clearHighlight();
    setSelected(null);
    focusTrail.getState().clear();
  }, [clearHighlight, focusTrail]);

  /**
   * A panel's interior is canvas background (PanelNode, decision #1): it keeps
   * its click from React Flow, so a click there never reaches the pane. Seen
   * on the way down, it drops the focus as a click on the pane does.
   */
  const handleClickCapture = useCallback(
    (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest(".panel-body")) {
        handlePaneClick();
      }
    },
    [handlePaneClick],
  );

  const handleHighlightValue = useMemo(
    () => ({
      highlightedConnectionIds,
      highlightedNodeIds,
      setHighlight,
      clearHighlight,
    }),
    [highlightedConnectionIds, highlightedNodeIds, setHighlight, clearHighlight],
  );

  /** The link's own choice, honoured once — a reader who closes it stays closed.
   *
   * Skipped under `previewMode`: the editor preview is selecting, not
   * playing, and skipping the auto-open is what keeps the rail off the
   * page the author is editing in.
   */
  const openedInitial = useRef(false);
  useEffect(() => {
    if (previewMode) return;
    if (openedInitial.current || !initialFlowId) return;
    openedInitial.current = true;
    startFlow(initialFlowId);
  }, [previewMode, initialFlowId, startFlow]);

  // Arrow keys drive the flow playback when the reader is playing a script.
  //   → / ↓  advance to the next step, or report the end of the script
  //   ← / ↑  go back one step, or report its start
  //
  // Skipped under `previewMode` (the editor preview is selecting, not
  // playing) and when focus is in a text field, contenteditable, or any
  // element that should consume keystrokes (so it never fights inputs or
  // native browser shortcuts). Cmd/Ctrl/Alt/Shift must be unmodified.
  useEffect(() => {
    if (previewMode) return;
    function isEditableTarget(target: EventTarget | null): boolean {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
      if (target.isContentEditable) return true;
      return false;
    }
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.shiftKey) return;
      if (isEditableTarget(e.target)) return;
      if (mode.kind !== "playing") return;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        if (playback.canGoForward) {
          e.preventDefault();
          playback.goNext();
          return;
        }
        // A branch point also has no next step. It is a choice the reader has
        // not made, so forward takes no way and reports no ending — without
        // this, pressing forward twice would step past the choice entirely.
        if (playback.isCondition) return;
        if (onReachedFlowEnd) {
          e.preventDefault();
          onReachedFlowEnd();
        }
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        if (playback.canGoBack) {
          e.preventDefault();
          playback.goBack();
          return;
        }
        if (onReachedFlowStart) {
          e.preventDefault();
          onReachedFlowStart();
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewMode, mode.kind, playback, onReachedFlowEnd, onReachedFlowStart]);

  const {
    nodes: projectedNodes,
    edges: projectedEdges,
    view,
  } = useReadDiagramFlow(diagram, reading, routePlay, focusedNodeId, catalog);
  const reactFlowInstance = useDiagramFlow();
  const focusedNodeIds = useMemo(
    () => (focusedNodeId ? new Set([focusedNodeId]) : NO_NODE_IDS),
    [focusedNodeId],
  );
  /**
   * A focused node shows the labels of the edges wired to it, even when the
   * canvas is zoomed out far enough to hide them. A tap is the only way to ask
   * on a touch screen, where there is no hover.
   */
  const revealedLabelEdgeIds = useMemo(() => {
    const ids = new Set<string>();
    if (!focusedNodeId) return ids;
    for (const connection of Object.values(view.connections)) {
      if (connection.sourceId === focusedNodeId || connection.targetId === focusedNodeId) {
        ids.add(connection.id);
      }
    }
    return ids;
  }, [focusedNodeId, view]);
  /**
   * The legend, as an overlay fixed to the screen (the viewer never draws the legend node).
   * Automatic shows it once two or more communication entries are visible; the author's `true`
   * always, `false` never; an embed host's `off` removes it.
   */
  const legendView = useMemo(() => legendOfView(view), [view]);
  const legendHostState = legendHostMode === "off" ? undefined : legendHostMode;
  const legendShown =
    !previewMode &&
    legendHostMode !== "off" &&
    diagram.showLegend !== false &&
    !isLegendEmpty(legendView.visible) &&
    (diagram.showLegend === true || legendView.visible.communication.length >= 2);
  const signatureByEdgeId = useMemo(() => {
    const byId = new Map<string, string>();
    for (const connection of view.shownConnections) {
      byId.set(connection.id, edgeSignature(connection, view.components));
    }
    return byId;
  }, [view]);
  const [legendHoverKey, setLegendHoverKey] = useState<string | null>(null);
  const [legendPinnedKey, setLegendPinnedKey] = useState<string | null>(null);
  // A reading owns the canvas's emphasis: the legend lets go of its own.
  useEffect(() => {
    if (!readingFlow) return;
    setLegendPinnedKey(null);
    setLegendHoverKey(null);
  }, [readingFlow]);
  useEffect(() => {
    if (!legendPinnedKey) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setLegendPinnedKey(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [legendPinnedKey]);
  const toggleLegendPin = useCallback(
    (key: string) => setLegendPinnedKey((current) => (current === key ? null : key)),
    [],
  );
  const legendKey = legendShown && !readingFlow ? (legendHoverKey ?? legendPinnedKey) : null;
  const edges = useMemo(
    () =>
      legendKey
        ? withLegendHighlight(projectedEdges, signatureByEdgeId, legendKey)
        : projectedEdges,
    [projectedEdges, signatureByEdgeId, legendKey],
  );

  /** A focused node, or a highlighted edge's ends, keep the light; the rest dims, as in the editor. */
  const nodes = useMemo(
    () =>
      withReaderFocus(
        projectedNodes,
        view,
        focusedNodeIds,
        highlightedNodeIds,
        Boolean(readingFlow),
        (id) => reactFlowInstance.getInternalNode(id)?.measured,
      ),
    [projectedNodes, view, focusedNodeIds, highlightedNodeIds, readingFlow, reactFlowInstance],
  );

  /**
   * The canvas follows the reading. Without this a reader was told about a
   * node and left to find it — the rail said "Redirect API" and the diagram
   * stayed where it was, often with that node off-screen.
   *
   * Under `previewMode`, "reading" means the editor is previewing a flow:
   * the entry step is the only step, and the canvas frames it instead of
   * the whole diagram, so the author sees what a reader will start on.
   */
  /**
   * Whether this render is framing a previewed flow's entry step rather than
   * the diagram as a whole.
   *
   * It decides `fitView` below, because the two cannot both have the canvas:
   * the framing runs on a double rAF, React Flow's own `fitView` waits for the
   * nodes to be measured, and measurement lands later — so the whole diagram
   * always won and the author was shown forty nodes instead of the one their
   * scene starts on.
   */
  const framesPreviewEntry = Boolean(previewFlow && previewEntryStepId);

  useFrameReadStep({
    reactFlowInstance,
    isReading: Boolean(readingFlow) || framesPreviewEntry,
    flow: previewFlow ?? readingFlow,
    currentStepId: previewEntryStepId ?? playing?.currentStepId ?? null,
  });

  /**
   * The whole diagram, when the entry step points at nothing that is on the
   * canvas — a step with no component, or one naming a component since
   * deleted. Without this, turning `fitView` off would leave such a preview
   * parked at the default viewport, showing empty space.
   */
  useEffect(() => {
    if (!framesPreviewEntry || !previewFlow || !previewEntryStepId) return;
    const step = previewFlow.steps?.[previewEntryStepId];
    const componentId = step?.componentId;
    const connectionId = step?.connectionId;
    if (componentId && reactFlowInstance.getNode(componentId)) return;
    if (connectionId && reactFlowInstance.getEdge(connectionId)) return;
    const id = requestAnimationFrame(() => void reactFlowInstance.fitView());
    return () => cancelAnimationFrame(id);
  }, [framesPreviewEntry, previewFlow, previewEntryStepId, reactFlowInstance]);

  /** Brings elements into view, once React Flow has drawn and measured them. */
  const frameNodes = useCallback(
    (ids: readonly string[]) =>
      frameComponents(
        reactFlowInstance,
        ids.filter((id) => reactFlowInstance.getNode(id)),
      ),
    [reactFlowInstance],
  );

  // What the host just changed, once React Flow has drawn and measured all of it: the update
  // reaches the canvas a moment later, more under load, and an edited element is measured
  // again after that — so the sizes must hold still for one tick. Timers, not animation frames:
  // a webview in a window that is not in front gets no frames, and the zoom should be there
  // when it comes back.
  useEffect(() => {
    if (!focus || focus.ids.length === 0) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let tries = 0;
    let previous: string | null = null;
    const attempt = () => {
      const signature = framingSignature(focus.ids, (id) =>
        reactFlowInstance.getNode(id) ? reactFlowInstance.getInternalNode(id)?.measured : null,
      );
      if (signature !== null && signature === previous) frameNodes(focus.ids);
      else if (++tries < 60) {
        previous = signature;
        timer = setTimeout(attempt, 50);
      } else if (signature !== null) frameNodes(focus.ids);
    };
    timer = setTimeout(attempt, 50);
    return () => clearTimeout(timer);
  }, [focus, frameNodes, reactFlowInstance]);

  // What the host points at: lit like a click, and brought into view only when it is not — the
  // reader's pan and zoom stay while it is on screen.
  const flowStore = useStoreApi();
  useEffect(() => {
    if (!select) return;
    const element = select.element;
    if (!element) {
      setFocusedNodeId(null);
      clearHighlight();
      return;
    }
    pointInspector(element);
    let ids: string[];
    if (element.kind === "component") {
      if (!reactFlowInstance.getNode(element.id)) return;
      clearHighlight();
      setFocusedNodeId(element.id);
      ids = [element.id];
    } else {
      const edge = reactFlowInstance.getEdge(element.id);
      if (!edge) return;
      setFocusedNodeId(null);
      setHighlight(edge.id, [edge.source, edge.target]);
      ids = [edge.source, edge.target];
    }
    const { width, height } = flowStore.getState();
    frameUnlessInView(reactFlowInstance, ids, { width, height });
    // Only a new pointing: not when the highlight it set changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [select]);

  /**
   * "Go to" in the inspector: the target becomes the selection and comes into view, and where
   * the reader was goes on the trail so "Back to …" returns there.
   */
  const handleFocusElement = useCallback(
    (componentId: string) => {
      const from = selectedRef.current;
      const fromName =
        from?.kind === "component"
          ? view.components[from.id]?.name
          : from
            ? view.connections[from.id]?.label
            : undefined;
      if (from) {
        focusTrail.getState().push({
          nodeIds: from.kind === "component" ? [from.id] : [],
          edgeIds: from.kind === "connection" ? [from.id] : [],
          viewport: reactFlowInstance.getViewport(),
          label: fromName || from.id,
        });
      }
      clearHighlight();
      setFocusedNodeId(componentId);
      pointInspector({ kind: "component", id: componentId });
      const { width, height } = flowStore.getState();
      frameUnlessInView(reactFlowInstance, [componentId], { width, height });
    },
    [view, reactFlowInstance, clearHighlight, pointInspector, flowStore, focusTrail],
  );
  const handleFocusBack = useCallback(() => {
    const entry = focusTrail.getState().pop();
    if (!entry) return;
    const nodeId = entry.nodeIds[0];
    const edgeId = entry.edgeIds[0];
    clearHighlight();
    if (nodeId) {
      setFocusedNodeId(nodeId);
      pointInspector({ kind: "component", id: nodeId });
    } else if (edgeId) {
      setFocusedNodeId(null);
      pointInspector({ kind: "connection", id: edgeId });
      const edge = reactFlowInstance.getEdge(edgeId);
      if (edge) setHighlight(edge.id, [edge.source, edge.target]);
    }
    void reactFlowInstance.setViewport(entry.viewport, { duration: 200 });
  }, [reactFlowInstance, clearHighlight, setHighlight, pointInspector, focusTrail]);

  const [searchOpen, setSearchOpen] = useState(false);
  /** Bumped on every request, so asking again while the search is open takes focus back. */
  const [searchFocus, setSearchFocus] = useState(0);
  const openSearch = useCallback(() => {
    setSearchOpen(true);
    setSearchFocus((n) => n + 1);
  }, []);
  useEffect(() => {
    if (!searchable) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && keyMatchesLetter(event, KEY.F)) {
        event.preventDefault();
        openSearch();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchable, openSearch]);
  // Only requests made while this canvas is up: one made before it (with nothing drawn yet)
  // must not open the search later, unasked.
  const handledSearchRequest = useRef(searchRequest);
  useEffect(() => {
    if (searchRequest === handledSearchRequest.current) return;
    handledSearchRequest.current = searchRequest;
    if (searchable) openSearch();
  }, [searchable, searchRequest, openSearch]);

  /** The same keys the editor's reading answers to. Skipped under `previewMode`:
   * there is no rail, and the keys would step through state the author never
   * opened. */
  useFlowReadingKeys({
    isReading: Boolean(readingFlow) && !previewMode,
    isCondition: playback.isCondition,
    onGoNext: playback.goNext,
    onGoBack: playback.goBack,
    onExit: playback.exitPlay,
    onStepOver: playback.stepOver,
    onStepOut: playback.stepOut,
  });

  // What the canvas leaves free on its right for the rail and the inspector. Under a narrow
  // window the inspector opens over the canvas instead, and only the rail's width is kept.
  const rootRef = useRef<HTMLDivElement>(null);
  const [rootWidth, setRootWidth] = useState(Number.POSITIVE_INFINITY);
  useEffect(() => {
    const el = rootRef.current;
    if (!sidePanels || !el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setRootWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, [sidePanels]);
  // The flows list steps aside while a flow is read; the reading rail takes the left.
  const columnShown = openPanel === "inspector" || (openPanel === "flows" && !readingFlow);
  const panelInset = sidePanels ? VIEWER_RAIL_WIDTH + (columnShown ? panelWidth : 0) : 0;
  const panelOverlaysCanvas =
    sidePanels && rootWidth - (readingFlow ? RAIL_W : 0) - panelInset < MIN_CANVAS_WIDTH;
  const canvasPaddingRight = panelOverlaysCanvas ? VIEWER_RAIL_WIDTH : panelInset;

  return (
    <div
      ref={rootRef}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        paddingTop: offsetTop,
        boxSizing: "border-box",
      }}
    >
      {/*
        Beside the canvas, not over it. The rail is the same one the editor
        reads with — a reading is text, and text laid over the picture it
        describes hides half the answer.
      */}
      {readingFlow && (
        <div style={{ position: "absolute", top: offsetTop, bottom: 0, left: 0, zIndex: 10 }}>
          <FlowReadingRail
            flow={readingFlow}
            diagram={diagram}
            currentStepId={playing?.currentStepId ?? null}
            currentStep={playback.currentStep}
            history={playing?.history ?? EMPTY_HISTORY}
            seen={playing?.seen ?? EMPTY_HISTORY}
            flows={flows}
            onSelectFlow={startFlow}
            canSwitchFlow={!lockedToInitialFlow}
            isCondition={playback.isCondition}
            canGoBack={playback.canGoBack}
            canGoForward={playback.canGoForward}
            onGoNext={playback.goNext}
            onGoBack={playback.goBack}
            onGoToStep={playback.goToStep}
            onChooseBranch={playback.chooseBranch}
            onExit={playback.exitPlay}
            callStack={playback.callStack}
            canStepOver={playback.stepOverTarget !== null}
            onStepOver={playback.stepOver}
            stepOutFrameId={playback.stepOutFrameId}
            onStepOut={playback.stepOut}
            pinnedKeys={playing?.pinnedKeys ?? EMPTY_HISTORY}
            onTogglePin={playback.togglePinnedKey}
          />
        </div>
      )}
      {/*
        The canvas keeps the definite size it always had, and the rail is laid
        over its left edge rather than beside it in a flex row: React Flow
        measures its container once, and a flex child that resolves to nothing
        on the first pass leaves it measuring nothing for good — the diagram
        never fits, and neither the reading nor the fit button can move it.
      */}
      <div
        className="viewer-canvas"
        onClickCapture={handleClickCapture}
        // The right button pans here, as in the editor: no browser menu at the end of the drag.
        onContextMenu={(event) => event.preventDefault()}
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          paddingLeft: readingFlow ? RAIL_W : 0,
          paddingRight: canvasPaddingRight,
          boxSizing: "border-box",
        }}
      >
        <HandleHighlightProvider value={handleHighlightValue}>
          <EdgeLabelRevealProvider value={revealedLabelEdgeIds}>
            <DiagramSurface
              policy={readPolicy()}
              readingDirection={diagram.direction ?? "LR"}
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              iconLookup={iconLookup}
              fitView={!framesPreviewEntry}
              onNodeClick={handleNodeClick}
              onNodeDoubleClick={handleNodeDoubleClick}
              onEdgeClick={handleEdgeClick}
              onPaneClick={handlePaneClick}
            >
              <DiagramControls
                onFitView={() =>
                  void frameDiagram(
                    reactFlowInstance,
                    flowStore.getState(),
                    kindOverlayFor(diagram),
                    FIT_VIEW_OPTIONS_READ,
                  )
                }
                className="!bg-card !border-border !rounded-lg !shadow-lg [&>button]:!bg-card [&>button]:!border-border [&>button]:!text-muted-foreground [&>button:hover]:!bg-surface-hover [&>button]:!rounded-md [&>button]:!w-8 [&>button]:!h-8"
              />
              <SharedLayer components={view.components} connections={view.connections} />
              <ViewerKindOverlay diagram={diagram} frame={!framesPreviewEntry} />
            </DiagramSurface>
          </EdgeLabelRevealProvider>
        </HandleHighlightProvider>

        {searchable && searchOpen && (
          <CanvasSearch
            components={diagram.snapshot.components}
            focusRequest={searchFocus}
            onClose={() => setSearchOpen(false)}
            onSelectResult={(id) => {
              setSearchOpen(false);
              // After the search has closed and the canvas re-rendered.
              setTimeout(() => frameNodes([id]), 0);
            }}
          />
        )}

        {legendShown && (
          <ViewerLegendOverlay
            legend={legendView.visible}
            overrides={view.legendOverrides}
            surface={legendSurface}
            hostMode={legendHostState}
            offsetLeft={readingFlow ? RAIL_W : 0}
            activeKey={legendKey}
            pinnedKey={readingFlow ? null : legendPinnedKey}
            highlightDisabled={Boolean(readingFlow)}
            onHover={setLegendHoverKey}
            onToggle={toggleLegendPin}
          />
        )}

        {showOpenInStructuraButton && <OpenInStructuraButton diagram={diagram} catalog={catalog} />}
      </div>

      {sidePanels && (
        <HandleHighlightProvider value={handleHighlightValue}>
          <ViewerSidePanels
            diagram={diagram}
            selected={selected}
            flows={flows}
            open={openPanel}
            onOpenChange={setOpenPanel}
            width={panelWidth}
            onWidthChange={setPanelWidth}
            readingFlowId={readingFlow?.id ?? null}
            onPlayFlow={startFlow}
            offsetTop={offsetTop}
            onClearSelection={handlePaneClick}
            onFocusElement={handleFocusElement}
            onFocusBack={handleFocusBack}
          />
        </HandleHighlightProvider>
      )}
    </div>
  );
};

export const ViewerCanvas = ({
  diagram,
  locale,
  theme = "light",
  catalog,
  offsetTop = 0,
  showOpenInStructuraButton = true,
  initialFlowId = null,
  previewMode = false,
  previewFlowId = null,
  onReachedFlowEnd,
  onReachedFlowStart,
  lockedToInitialFlow = false,
  searchable = false,
  searchRequest = 0,
  focus = null,
  onElementClick,
  onElementDoubleClick,
  select = null,
  legendSurface,
  legendHostMode,
  sidePanels,
}: ViewerCanvasProps) => (
  <ViewerI18nProvider locale={locale}>
    <CanvasThemeProvider theme={theme}>
      <DiagramFlowProvider>
        <FocusTrail.Provider>
          <SharedReveal.Provider>
            <ReferencesTab.Provider>
              <ViewerCanvasContent
                diagram={diagram}
                catalog={catalog}
                offsetTop={offsetTop}
                showOpenInStructuraButton={showOpenInStructuraButton}
                initialFlowId={initialFlowId}
                onReachedFlowEnd={onReachedFlowEnd}
                onReachedFlowStart={onReachedFlowStart}
                lockedToInitialFlow={lockedToInitialFlow}
                previewMode={previewMode}
                previewFlowId={previewFlowId}
                searchable={searchable}
                searchRequest={searchRequest}
                focus={focus}
                onElementClick={onElementClick}
                onElementDoubleClick={onElementDoubleClick}
                select={select}
                legendSurface={legendSurface}
                legendHostMode={legendHostMode}
                sidePanels={sidePanels}
              />
            </ReferencesTab.Provider>
          </SharedReveal.Provider>
        </FocusTrail.Provider>
      </DiagramFlowProvider>
    </CanvasThemeProvider>
  </ViewerI18nProvider>
);
