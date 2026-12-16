# Proposal

## Why

Other sites should be able to draw a Structura diagram with the same viewer the app uses
(ADR-0020). The viewer is one component, `ViewerCanvas`, already mounted by `/viewer`, by
`embed.html` and, through it, by the VSCode extension. A spike that mounted it outside the app found
that it is close to a library but not isolated: it reaches 439 source files, among them the whole
editor store, collaboration, persistence, plugins, languages and a Monaco editor (a 3.6 MB chunk); it
throws without a `Router`; and mounting it fills the editor's store with seed diagrams. Two viewers on
one page share focus-trail, preferences and catalog state.

These are defects of the app today (a reader's code importing an editor dialog, a viewer that
hydrates the editor's store), not only costs of a future package. This change fixes them and fixes
the contract that keeps them fixed, so the package that follows is a packaging step and not a
refactor.

## What Changes

- **Cut the reader's chains on editor code.** The reader's flow code stops importing through the
  `canvas/flow` barrel that exports `FlowPanel` (and with it `MermaidImportDialog`, Monaco, `languages`
  and `plugins`); the viewer's edge stops importing collaboration; `frameDiagram` frames the diagram
  it is given instead of reading `diagram.store`; the legend's collapsed state and the theme come in by
  props or a context with a default instead of `kvStorage` and `useTheme`; the viewer's side rail no
  longer depends on the app's `PanelRail`.
- **Router-free viewer.** Navigation out of the viewer is one callback, `onNavigate`, provided through
  a context with a no-op default. The `useNavigate` callers on the viewer's path read it. `embed.html`
  no longer needs a `MemoryRouter` for the viewer; the editor keeps the router and supplies a
  context value that navigates.
- **State per viewer instance.** The stores the viewer touches (focus trail, canvas preferences,
  catalog UI, icons) are created per viewer, behind a provider with a store factory, and the viewer
  never reads or hydrates `diagram.store`. The editor keeps its singletons and its hot path.
- **Per-viewer i18n.** The viewer's strings resolve through an isolated i18next instance with `en` and
  `pt-BR`; it neither reads nor replaces the host's i18n.
- **A guard.** `viewer-isolation.guard.test.ts` fails when the viewer reaches `features/collaboration`,
  `infrastructure/persistence`, `features/plugins`, `features/languages`, Monaco or
  `diagram.store`, or when a module outside the viewer mounts a second read-only canvas. It starts as
  a ratchet over today's violations and ends empty.

## Non-Goals

- No new package, no npm publication and no Shadow DOM: those are the next steps of ADR-0020 and
  need this change first.
- No change to the `STRUCTURA_*` embed protocol or to the VSCode extension. They must keep working
  without edits, and a test says so.
- No change to the editor's behaviour, to its singleton stores or to the canvas hot path
  (`docs/concepts/canvas-hot-path.md`).
- No compile step for text languages and no change to the plugin runtime.
- No new public props. This change makes the existing props honest; it does not widen them.

## Impact

- Code: `features/viewer`, `features/canvas` (flow, edges, nodes, focus, toolbar, core),
  `embed/EmbedPreview.tsx`, `pages/ViewerPage.tsx`, the stores listed above.
- Docs: ADR-0020 (status stays Proposed until the package ships), `docs/architecture/extension-points.md`
  gets a "Viewer" row.
- Risk: a visual regression in the viewer. The existing `viewer-*.test.tsx` suites and
  `editor-viewer-render-parity.cy.ts` are the net.
