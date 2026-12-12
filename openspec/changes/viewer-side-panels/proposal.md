# Proposal

## Why

The editor canvas and the reading canvas (`ViewerCanvas`: share link, `/viewer`, embeds) have drifted
apart. The editor has a right-hand rail with docked panels (inspector for elements, connections and
the diagram; flows; plugin panes). The viewer has none: a reader who clicks a node sees it lit and
nothing else, so a description, a technology, a list of connections or a flow's detail is out of
reach unless they import the diagram into their own workspace.

This is the **first step** of bringing the viewer closer to the editor, under one rule: **the viewer
never changes the diagram**. It only shows it.

## What Changes

- **A right rail in the viewer** (`PanelRail`, the same component the editor uses) with the
  **Inspector** button. Clicking an element or connection selects it and opens the inspector on it;
  clicking the pane shows the diagram's own panel; the rail button folds and unfolds it.
- **The inspector in the viewer reuses the editor's panels** (`ComponentPanel`, `ConnectionPanel`,
  `DiagramPanel`, the registered element panels, the Connections tab) in a **read-only mode**: same
  layout and sections, but values are text, inputs are not editable, and every control that writes
  (delete, duplicate, group, add, colour pickers, swap direction, version resolution) is absent.
- **Panels stop assuming the global store.** They read through a `PanelSource` context. The editor
  provides the store; the viewer provides the `Diagram` it was handed (share link, file and embed
  diagrams are not in the store). Writes go through a `usePanelActions()` that is inert when the
  panel is read-only, as a second barrier behind the hidden controls.
- **Surfaces**: the shared link and `/viewer` get the rail. The **embed** (`EmbedPreview`) and the
  editor's scene preview (`previewMode`) do not; the rail is opt-in through a new `ViewerCanvas`
  prop (`sidePanels`), off by default.

## Out of scope (next steps)

- Flows panel, plugin document panes and the chat in the viewer. The reader already has
  `FlowReadingRail` and `FlowInvite` for flows; mapping them onto the rail is a later change.
- Any editing in the viewer, including notes or comments.
- Embeds, and the VSCode extension's webview.

## Capabilities

### New Capabilities

- `viewer-side-panels`: the viewer's panel rail and its read-only inspector.

### Modified Capabilities

None. The editor's behaviour does not change; its panels gain a source and a read-only switch whose
defaults reproduce today's behaviour.

## Impact

- `src/features/canvas/panels/**` (≈19 files read the store; two call `useDiagramStore.getState()`
  directly, which a context cannot intercept).
- `src/features/viewer/components/ViewerCanvas.tsx`, `SharedDiagramView.tsx`, `pages/ViewerPage.tsx`.
- `src/components/PanelRail.tsx` is reused unchanged.
- i18n: new keys in `en.json` and `pt-BR.json`.
- No store, persistence, plugin API or collaboration change.
