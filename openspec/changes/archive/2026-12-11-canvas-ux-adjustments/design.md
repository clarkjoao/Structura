# Design

Four independent parts. Each can be implemented and merged alone; the order in `tasks.md` is the
recommended one. Hard rules of `AGENTS.md` apply: i18n for every string (en + pt-BR), no `any`,
type guards for panels (`isPanelComponent`), store changes through slices with `pushHistory` when
they are edits, persistence only through `kvStorage`.

## Context (verified in the code)

- Selection lives in `useCanvasSelectionStore`
  (`src/features/canvas/hooks/useCanvasSelectionStore.ts`): `selectedNodeId` (primary),
  `selectedNodeIds`, `selectedEdgeId`. Invariant: `selectedNodeId === null || selectedNodeIds.has(selectedNodeId)`,
  re-established by every setter (`derivePrimary`). Wrapped by `useCanvasSelection` and
  `useCanvasVisualState`.
- "Go to" in the Connections tab calls `onFocusElement` = `handleSearchSelect`
  (`hooks/useCanvasInteraction.ts:202`) → `focusComponentsOnCanvas`
  (`focus/focusComponents.ts`), which replaces the selection and calls `frameComponents` (fitView).
  The same `onFocusElement` also serves the search results, `ConnectionsTab`'s references section
  and `NodeQuickActionsBar` (ref → original).
- An edge click (`onEdgeClick` in `hooks/useCanvasEventHandlers.ts:333`) sets the highlight, the
  single `selectedEdgeId`, and empties the node selection. `onSelectionChange` (same file) only
  reports nodes. Edge `selected` is projected from `selectedEdgeId` in
  `edges/data/buildEdges.ts:188` and `edges/edgeOverlays.ts:18` (`selectedEdgeOverlay`).
- Cmd+A and Delete live in `hooks/keyboard/useSelectionShortcuts.ts`; the multi-selection modifier
  keys are `MULTI_SELECTION_KEY_CODES = ["Meta","Control","Shift"]` (`core/reactFlowBaseConfig.ts:50`).
- The inspector is `ElementPanel` (`panels/ElementPanel/index.tsx`), docked by `PanelFrame`
  (`shell/PanelFrame.tsx`), folded state in `useCanvasPreferencesStore.elementPanelCollapsed`.
  It is rendered by `chrome/CanvasRightRail.tsx` next to the chat panel. A click on an element
  calls `unfoldInspector()` (`useCanvasEventHandlers.ts:49`).
- The flows panel is `showFlows` state in `pages/workspace/WorkspaceContent.tsx`; it already
  displaces the inspector (`InspectorRailToggle displacedBy`, `onYieldFlowPanel`). Plugin document
  panes are a module-level store `plugins/components/document-pane-state.ts` rendered by
  `DocumentPaneSlot`, a sibling column of the canvas. Nothing today closes a document pane when the
  inspector opens or the reverse.
- Duplicate: `utils/duplicateSelection.ts` → `copyToClipboard(ids)` then
  `pasteFromClipboard(getCenterOfNodes(...))`; `getCenterOfNodes` (`hooks/keyboard/helpers.ts:198`)
  adds a fixed `+20,+20`. `clipboard.slice.ts` writes `baseX + relativeOffsets[i].dx` per node.
  Callers: `useCopyPasteShortcuts` (Cmd+D), `MultiSelectPanel`, `CanvasContextMenu`,
  `useElementShell`, `NodeContextMenu` (via those).

## Part 1 — Focus trail

**State**: a new small Zustand store `src/features/canvas/focus/focusTrail.store.ts` (not
persisted):

```ts
interface FocusTrailEntry {
  nodeIds: string[]; // the selection to restore (primary first)
  edgeIds: string[]; // restored edge selection (Part 2), may be empty
  viewport: { x: number; y: number; zoom: number };
  label: string; // display name of the primary element, captured at push time
}
interface FocusTrailState {
  entries: FocusTrailEntry[]; // top = last element
  push: (entry: FocusTrailEntry) => void; // cap MAX_FOCUS_TRAIL = 20, drops the oldest
  pop: () => FocusTrailEntry | undefined;
  clear: () => void;
}
```

**Who pushes**: a new function `navigateToComponent(reactFlow, visualState, componentId)` in
`focus/focusComponents.ts` captures the current selection + `reactFlow.getViewport()` + the primary
element's name, pushes it (skipped when the current selection is empty or already equals the
target), then calls `focusComponentsOnCanvas`. `handleSearchSelect` stays as is (search does not
push). A new handler `handleNavigateTo` in `useCanvasInteraction.ts` wraps `navigateToComponent`
and is what `onFocusElement` of `ElementPanel` / `NodeQuickActionsBar` receive in `Canvas.tsx`
(three call sites at lines ~270, ~360, ~431). The search input keeps `handleSearchSelect`.

**Who pops**: `goBackInFocusTrail(reactFlow, visualState)` in the same file: pops, validates that
the entry's ids still exist (`reactFlow.getNode`), drops missing ids (if none are left, pops the
next entry; if the trail is exhausted, no-op), restores selection through the store setters
(never writing `selectedNodeId` without `selectedNodeIds`), and calls
`reactFlow.setViewport(viewport, { duration: FIT_VIEW_DURATION_MS })`.

**Who clears**: `clear()` on (a) `clearCanvasSelection` (`useCanvasVisualState.ts`, which runs on
diagram change and Esc layer 3), (b) any node/edge click or box selection handled in
`useCanvasEventHandlers.ts` (`onNodeClick`, `onEdgeClick`, `onPaneClick`, `onNodeDoubleClick`),
(c) `handleSearchSelect`. A click is a new intention; the trail is only for chained "go to".

**UI**: `ElementPanel/shell/PanelHeader.tsx` shows a "Back to {{name}}" button (icon
`ArrowLeft`/`Undo2`, `data-testid="focus-trail-back"`) when `entries.length > 0`, label from the
top entry. Shortcut `Alt+ArrowLeft` in `hooks/keyboard/useSelectionShortcuts.ts` (ignored while
typing in an input, same guard the file already uses). Add the shortcut to
`components/ShortcutsModal.tsx`. i18n keys: `focusTrail.back` ("Back to {{name}}" /
"Voltar para {{name}}"), `shortcutsModal.focusBack`.

**Why a store, not React state**: `ElementPanel` is keyed by selection
(`CanvasRightRail.tsx:76`, `key={selectedNodeId ?? ...}`) and remounts on every navigation, so
panel-local state would be lost.

## Part 2 — Edge multi-selection and Cmd+A cycle

**Model**: `useCanvasSelectionStore` gets `selectedEdgeIds: Set<string>` and keeps
`selectedEdgeId` as the primary. New invariant (document it next to the existing one):
`selectedEdgeId === null || selectedEdgeIds.has(selectedEdgeId)`. Add `setSelectedEdgeIds(ids | updater)`
with a `derivePrimaryEdge` mirroring `derivePrimary`. `setSelectedEdgeId(id)` becomes: `id === null`
→ clears both; otherwise → `selectedEdgeIds = new Set([id])` (same "promoting a non-member moves the
selection" rule as nodes). `clearSelection` clears the set too. Mirror the field in
`useCanvasSelection` and `CanvasVisualState` (`selectedEdgeIds`, `setSelectedEdgeIds`).

**Click**: `onEdgeClick` receives the `MouseEvent`; when `isMultiSelectModifier(event)` (Meta,
Control or Shift, reuse `MULTI_SELECTION_KEY_CODES`) it toggles the edge in `selectedEdgeIds`
and does NOT clear the node selection. Without a modifier it behaves as today (single edge, nodes
cleared, highlight on edge + both ends). With several edges selected the highlight is the union of
those edges and their endpoints (`setHighlight(edgeIds[], nodeIds[])`, already accepts arrays).

**Nodes + edges together**: `onSelectionChange` currently calls `setSelectedEdgeId(null)` when
nodes are selected; change it so that this happens only when the report is a plain (non-modifier)
node selection and there was no edge selected by modifier. Concretely: an edge set survives a
selection change only while the modifier is held; box selection is nodes-only as today, and
Cmd+A is the way to get both.

**Projection**: `buildEdges.ts:188` and `selectedEdgeOverlay` take `selectedEdgeIds: ReadonlySet<string>`
instead of one id (`edge.selected = ids.has(conn.id)`). Callers: `edges/useCanvasEdges.ts`,
`core/projectDiagram.ts`. Viewer/read paths pass an empty set.

**Delete**: `useSelectionShortcuts` passes `[...selectedEdgeIds]` to `removeElements` and clears
the set. `removeElements` already takes `edgeIds: string[]` — verify it is one `pushHistory`.

**Cmd+A cycle**: a small pure helper `selectAllScope.ts` in `selection/`:

```ts
type SelectAllScope = "all" | "nodes" | "edges";
function nextSelectAllScope(prev: SelectAllScope | null, elapsedMs: number): SelectAllScope;
// null or elapsedMs > SELECT_ALL_CYCLE_WINDOW_MS (1500) → "all"; then all→nodes→edges→all
```

State (last scope + timestamp) is a `useRef` inside `useSelectionShortcuts`. Applying a scope:
`all` → every node id + every edge id; `nodes` → node ids, edges cleared; `edges` → edge ids,
nodes cleared. Node ids come from `reactFlowInstance.getNodes()` filtered to selectable nodes
(exclude locked/hidden/legend nodes — reuse the filter `getSelectedNodes`/`getCopyableIds` use;
if none exists, exclude `node.hidden`, `node.selectable === false`). Edge ids from
`reactFlowInstance.getEdges()` filtered by `!edge.hidden`. Show a `sonner` toast
`selectAll.scope.{all,nodes,edges}` with a stable `id` so repeated presses replace the toast.
When there is nothing of one kind (no edges, or no nodes) every press selects all: the other scopes would be empty or equal to all.

**Edge inspector for N edges**: `ElementPanel/index.tsx` currently branches on `selectedEdgeId`.
When `selectedEdgeIds.size > 1` render the new `MultiEdgePanel.tsx` (same folder), built from the
`ConnectionPanel` sections that make sense in batch (stroke style, width, colour, markers, kind,
animation). It writes through one new store action `updateConnections(ids, patch)` (one
`pushHistory`, `touchDiagram`) in the connections slice; register it in the store action list and
`history-coverage.guard.test.ts` as a history-writing action. The mixed case (nodes AND edges
selected) shows `MultiSelectPanel` for the nodes with an "N connections selected" row and a delete
button; do not build a combined inspector.

**Other readers of `selectedEdgeId`** (keep working through the primary): `useCollabSelectionBroadcast`
(unchanged, broadcasts the primary), `useElementPanelGate`, `useCanvasKeyboard`,
`useEdgeWaypointShortcuts` / `reset-edge-waypoints.ts` (waypoint edits only when exactly one edge
is selected), `useFocusTitleRequest`, `FlowScriptPanel`, `CanvasRightRail`, `plugin-api.ts:343`
(`getSelection()` returns `{ componentIds, connectionId, connectionIds }`; bump the plugin API
minor version and document the new field in `docs/architecture/extension-points.md`).

## Part 3 — Duplicate placement

Put the rule in one pure function `planDuplicatePosition` in `utils/duplicatePlacement.ts`:

```ts
function planDuplicatePosition(input: {
  bounds: { x: number; y: number; width: number; height: number }; // selection bbox, canvas space
  occupied: ReadonlyArray<{ x: number; y: number; width: number; height: number }>;
  direction: "LR" | "TB" | undefined;
  gap?: number; // default DUPLICATE_GAP = 40
}): { x: number; y: number }; // top-left of the copy's bbox
```

Algorithm: candidate = right of `bounds` (`x = bounds.x + bounds.width + gap`, same `y`) when
direction is `LR`/undefined; below (`y = bounds.y + bounds.height + gap`, same `x`) when `TB`.
While the candidate rectangle (same size as `bounds`) overlaps any `occupied` rectangle, advance
by `size + gap` along the same axis (max 50 tries, then accept the last candidate). Overlap is
strict (touching edges is fine).

`duplicateSelection` calls it only when the selection contains a panel/group
(`isPanelComponent`, never a string compare) — including panel children selected together with
their panel. `bounds` = union of the layouts of the selected top-level nodes (absolute canvas
coordinates, children of a pasted panel move with it through `relativeOffsets`, so use only the
top-level selected nodes; sizes from `getCachedCanvasSnapshot(diagram).nodeLayouts[id].width/height`
with the same defaults the canvas uses when unmeasured — look at `core/projectDiagram.ts` or
`layout/sizes` rather than inventing numbers). `occupied` = every other top-level (parentless)
node's layout. The returned top-left is converted to the paste anchor: `pasteFromClipboard`
positions the clipboard's own minimum x/y at `position`, so pass the top-left directly (it already
adds `relativeOffsets`). `getCenterOfNodes` and its `+20` stay for non-panel selections.

`duplicateSelection` is the single choke point for Cmd+D, `MultiSelectPanel`, the context menus
and `useElementShell`; do not add placement logic at those call sites. Pasting (Cmd+V) keeps its
own cursor-based position.

If the selection mixes a panel and a node that is a child of a _different_ panel, only the
selected top-level nodes drive `bounds` (a child with a non-selected parent is pasted with
`preserveParentWhenMissing` as today and is not part of the bounds).

## Part 4 — One docked panel at a time

Docked panels: **inspector** (`elementPanelCollapsed === false` and shown), **flows**
(`showFlows`) and **document pane** (`getOpenPaneId() !== null`). The chat (`useCanvasChat`) is
excluded and untouched.

A new module `src/components/dockedPanels.ts` (no React) owns the rules and the three owners
register closers, avoiding a new global store that duplicates state:

```ts
type DockedPanel = "inspector" | "flows" | "document";
function registerDockedPanelCloser(panel: DockedPanel, close: () => void): () => void;
function openDockedPanel(panel: DockedPanel): void; // runs every other panel's closer
```

Wiring (each owner calls `openDockedPanel` from the place that opens it, and registers its closer):

- **document pane**: `setOpenPaneId(id)` in `document-pane-state.ts` calls
  `openDockedPanel("document")` when `id !== null`; registers closer `() => setOpenPaneId(null)`
  (guard against recursion: the closer sets state directly without re-calling `openDockedPanel`).
- **flows**: `WorkspaceContent` calls `openDockedPanel("flows")` when `setShowFlows(true)`;
  closer `() => setShowFlows(false)`. The existing `useFlowPanelHandover` (re-opens flows after a
  recording ends) must go through the same path.
- **inspector**: opening means `setElementPanelCollapsed(false)` — from `unfoldInspector()`
  (`useCanvasEventHandlers.ts:49`), from `InspectorRailToggle` and from the panel-frame expand
  button. Each calls `openDockedPanel("inspector")`; closer = `setElementPanelCollapsed(true)`.
  `InspectorRailToggle`'s `displacedBy` prop stays: flows takes the inspector's column without folding it, so the inspector closer ignores `openedBy === "flows"` and the inspector comes back when flows closes — remove it only if `shell.test.tsx` is updated in the same change.

Consequence to check: while a document pane is open, a canvas click that selects an element calls
`unfoldInspector()` → closes the pane. This is intended ("opening a new one closes the old one"),
but the pane's author may be mid-edit; the pane unmounts like any panel close. Document it in the
spec scenario, do not add a prompt.

The inspector's `showElementPanel` gate (`useElementPanelGate`) is unchanged: with the inspector
folded it renders only the rail button, so exclusivity is expressed through the folded
preference.

## Risks

- **React #185 (selection loops)**: `onSelectionChange` ↔ store round trips are fragile (see the
  comments in `useCanvasEventHandlers.ts`, `staleSelectionReport.ts`, `useLocalNodes.ts`). Part 2
  must not write the node selection from the edge path. Add a test that toggling an edge with a
  modifier does not change `selectedNodeIds` identity.
- **`useLocalNodes` is fragile** (AGENTS.md): do not touch it; edges are projected from the store
  in `useCanvasEdges`.
- **Plugin API contract**: additive only (`connectionIds`), bump the minor version.
- **History**: selection and viewport are not edits; none of Parts 1, 2 (selection), 4 write
  history. `updateConnections` and the batch delete do (one step each).
