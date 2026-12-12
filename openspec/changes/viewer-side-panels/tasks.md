# Tasks

How to use this file: each block is a work package for one subagent. A comes first and alone (it
touches every panel); B and C follow A and can run in parallel (B: panels, C: viewer). D last.
Read `design.md` and `specs/viewer-side-panels/spec.md` first. Every block ends with
`npm run typecheck`, `npm run lint`, `npm run test`, `npm run cycles:check` and
`npm run format:check` green. Never use `any`; type guards not `type ===`; every string in both
`en.json` and `pt-BR.json`. The plugin API (`plugin.types.ts`) must not change.

## A. Panel source (no behaviour change in the editor)

- [x] A.1 Create `src/features/canvas/panels/ElementPanel/panelSource.context.tsx` with `PanelSource`, `PanelSourceProvider`, `usePanelSource()` (store-backed default when there is no provider), `useReadOnlyPanel()` and `usePanelActions()` (inert, frozen, same keys when read-only). Verify: unit test of the default, of a provider value, and that read-only actions do nothing
- [x] A.2 Move every store read in `panels/ElementPanel/**` and `MultiSelectPanel.tsx` to `usePanelSource()` / `usePanelActions()`, file by file (list in `proposal.md` Impact; get it with `rg "useDiagramStore|useDiagramActions|useActiveDiagram|useComponent\b|useConnections?\b|useResolvedComponents|useFlows|useAllServices|useAllComponents" src/features/canvas/panels`). Replace the two `useDiagramStore.getState()` calls. Verify: the existing panel tests pass untouched
- [x] A.3 Add the grep guard test from `design.md` §4 (no store import or `getState()` under `panels/**` outside the context file). Verify: it fails on a planted import and passes on the tree

## B. Read-only rendering (needs A)

- [x] B.1 Field primitives (`components/Field.tsx`, `KindSelectField`, `TechnologyCombobox`, `ElementTypeSelect`, text inputs) render text in read-only and nothing for an empty value. Verify: a test per primitive in both modes
- [x] B.2 Hide write controls per `design.md` §2.2 in `index.tsx`, `ComponentPanel`, `ConnectionPanel`, `ConnectionsTab`, `TechnologyColors`, `DiagramPanel`, `DiagramLegendSection`, the notices and `sections/*`; hide `PluginPanelSlot`. Verify: a test mounts each panel read-only and asserts no `button`/`input` with a write role remains (use a shared helper `expectNoWriteControls`)
- [x] B.3 Panels with no read form (§2.4) fall back to their read part. Verify: a test for `SvgPanel`, `JsonViewerPanel`, `ExternalElementPanel`
- [x] B.4 Confirm the editor path is unchanged: run the full panel test folder with no provider. Verify: green, no snapshot changes

## C. Viewer integration (needs A)

- [x] C.1 `ViewerCanvas` prop `sidePanels?: boolean` (default false). State `selected: ViewerElementRef | null` set by node, edge and pane clicks and by `select`/`onElementClick`. Verify: `viewer-side-panels.test.tsx` for the selection scenarios
- [x] C.2 Render `PanelRail` + inspector column (absolute, right) wrapping the editor's `ElementPanel` in `PanelSourceProvider` (`readOnly: true`, the viewer's `diagram`, resolved components/connections, flows, catalog). Local fold state and width. Verify: tests for the rail, fold and "No rail without the prop"
- [x] C.3 Canvas `paddingRight`, fit using the visible width, overlay below 320 px (`design.md` §3). Verify: a test of the computed padding and of the overlay switch; check fit by reading the viewport transform
- [x] C.4 "Go to" and "Back to …": `onFocusElement` selects and frames with `frameUnlessInView`; keep a small trail local to the viewer or reuse `focusTrail.store` if it has no editor dependency. Verify: the "Go to a peer" scenario
- [x] C.5 Pass `sidePanels` from `SharedDiagramView` and `ViewerPage` (all three sources); not from `EmbedPreview` or `previewMode`. Verify: a routes test per host
- [x] C.6 i18n keys (`viewerPanels.*`: rail label, inspector, fold) in `en.json` and `pt-BR.json`

## D. Read-only guarantee and docs

- [x] D.1 The tour test from `design.md` §4 (every element kind, connection, diagram; spy on every store action; deep-equal the prop)
- [x] D.2 A shared diagram absent from the store, and one whose id exists with different data, show the shared data
- [x] D.3 Update `docs/concepts` (the viewer / canvas notes), `CHANGELOG.md`, and the shortcuts modal only if a shortcut is added (none is planned)
- [ ] D.4 Manual check in `npm run dev` on a share link and on `/viewer?diagramId=…`: click a node, a connection, the pane, "go to", fold, resize, narrow window. Verify: describe the results in the PR
- [ ] D.5 `npm run build` and `npm run perf` (large-diagram budgets must not move)

## E. Flows panel (added after review)

- [x] E.1 Extract `FlowCardSummary` from the editor's `FlowPanel` and share it with the viewer
- [x] E.2 `ViewerFlowsPanel`: list, tag filter, hover highlight, play; no record/import/edit/duplicate/remove
- [x] E.3 One docked panel at a time in the viewer; the list steps aside while a flow is read
