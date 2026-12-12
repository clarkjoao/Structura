# Design

## 1. Panel source (the one structural change)

Today `ElementPanel` and its children call `useDiagramStore`, `useActiveDiagram`, `useComponent`,
`useConnections`, `useResolvedComponents`, `useFlows`, `useAllServices` and `useDiagramActions`
directly. The viewer's diagram is a prop, so none of that works there.

Add `src/features/canvas/panels/ElementPanel/panelSource.context.tsx`:

```ts
interface PanelSource {
  diagram: Diagram; // the diagram being shown
  components: Readonly<Record<string, Component>>; // resolved (shared refs followed)
  connections: Readonly<Record<string, Connection>>;
  flows: readonly Flow[];
  catalog: ReaderCatalog; // names of services and linked diagrams
  readOnly: boolean;
}
```

- `usePanelSource()` returns the context value. With **no provider** it returns the store-backed
  value (built from the existing selectors), so every existing call site and test keeps working
  unchanged. This default is what keeps the editor's behaviour identical.
- `usePanelActions()` returns `useDiagramActions()` when `!readOnly`, and a frozen object of no-ops
  with the same keys when `readOnly`. It is a second barrier: the controls are also hidden.
- Panels replace their direct store reads with `usePanelSource()` field reads. Do **not** add new
  selectors to the store for this.
- The two direct `useDiagramStore.getState()` calls (`ComponentPanel.tsx` near line 47,
  `ExternalElementPanel.tsx` near line 47) become reads from the source. A context cannot reach
  `getState()`, so leaving them would show the **reader's own workspace** data in a shared diagram.

## 2. Read-only rendering

`readOnly` is read with `useReadOnlyPanel()`. Rules, in order of preference:

1. **Shared field primitives decide** (`components/Field.tsx`, `KindSelectField`, `TechnologyCombobox`,
   `ElementTypeSelect`, the text/textarea inputs): in read-only they render the value as text, with
   the same label and spacing, and an empty value renders nothing (no empty boxes, no placeholders).
   This covers most of the surface with a few edits.
2. **Section-level controls that write are not rendered**: delete, duplicate, group (`canGroup`
   block in `index.tsx`), add child/endpoint/table, colour presets and `TechnologyColors`, swap
   connection direction, handle reordering, version "keep/take" (`VersionConflictNotice`),
   `CollabEditingWarning` (nothing to warn about), `PluginPanelSlot` for the element inspector
   (plugins may write; hidden until they declare read-only support).
3. **Navigation stays**: "go to" in the Connections tab and references selects that element in the
   viewer and frames it (`frameUnlessInView`). The focus trail's "Back to …" button works too, since
   it only changes selection and viewport.
4. **Panels with no read-only form** (anything that is only an editor, e.g. `JsonViewerPanel`'s
   edit area, `SvgPanel` upload) show their read part or the generic summary, never an editor.

## 3. Viewer integration

- State lives in `ViewerCanvasContent`: `selected: ViewerElementRef | null` (reuse the type), plus
  `panelOpen` (folded state, local, default open when something is selected). The viewer already
  lights a clicked node through `setFocusedNodeId` / `setHighlight`; selection for the panel is the
  same click. Do not introduce `useCanvasSelectionStore` here (it is the editor's).
- `select` (host-driven pointing) and `onElementClick` keep working and also set `selected`.
- Layout: the viewer keeps the canvas at its definite size (see the comment above `viewer-canvas`
  about React Flow measuring a container once). So the rail and panel are **absolute, on the right**,
  and the canvas gets `paddingRight` equal to rail + open panel width, mirroring the left reading
  rail's `paddingLeft: RAIL_W`. Never put the canvas in a flex row.
- Width: reuse `ELEMENT_PANEL_MIN_WIDTH`/`MAX_WIDTH` and `PanelColumn` for resize; the width is the
  viewer's own local state (the editor's `elementPanelWidth` preference is not shared with a
  read-only surface).
- Left reading rail and right panel can both be open; below a minimum canvas width (320 px) the
  inspector opens over the canvas instead of squeezing it.
- `fitView`/`frameDiagram` must account for the covered right edge, as the editor does for its
  panel: pass the reduced width, never fit behind the panel.

## 4. Read-only guarantees (test them)

- A test mounts the viewer with a diagram, selects every kind of element and the diagram, and
  asserts that no `updateX/removeX/addX/...` is ever called on the module store and the diagram
  prop is deep-equal afterwards.
- A test asserts that, with no provider, an editor panel still writes (the default is unchanged).
- A grep guard test: no file under `panels/**` may import `useDiagramStore` or call `getState()`
  outside `panelSource.context.tsx` (keeps the abstraction from eroding).

## 5. Risks

- `ComponentPanel` is large and mixes reads and writes; split edits per section to keep diffs
  reviewable. Run the existing panel tests on each step.
- Hidden controls in the editor must not regress: the default `readOnly = false` path is covered by
  the existing tests; add none of the new branches to the editor's render path.
- A shared diagram carries `ReaderCatalog`, not the full store: sections that need other diagrams'
  data (`ExternalElementPanel`, linked-diagram names) must fall back to the catalog, never to the
  store.
