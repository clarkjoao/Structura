# Proposal

## Why

A reader opening a diagram in VIEW mode (a shared link, or the embed in VSCode and docs) cannot
tell what the different edges mean. Today's legend is an opt-in node (`showLegend`) placed under
the diagram: it scales with the zoom, falls off screen on large diagrams, and only tells sync from
async. Communication between systems is what a reader of an architecture cares about most, and it
is what the legend explains least.

## What Changes

- **Generated communication legend**: every distinct visual edge style in use — colour, stroke,
  width, animation, ends; a _signature_ — becomes one legend entry with a sample line. Its name is
  generated from the `kind` and `technology` of the connections drawn with it ("event · Kafka",
  "call · HTTP, gRPC +1"). Faithful to the drawing: no new colour rule is applied to edges.
- **VIEW overlay**: the `ViewerCanvas` no longer draws the legend node; it shows a
  viewport-anchored, collapsible overlay instead. Open by default on a shared link, collapsed by
  default in the embed; the embed host can force `open | collapsed | off` with a protocol message.
- **Highlight by entry**: hovering an entry highlights that signature's edges and dims the rest;
  a click pins the highlight, a second click or Esc clears it.
- **`showLegend` becomes tri-state**: absent = auto (overlay shown in VIEW when there are 2+
  signatures), `true` = always, `false` = never. Absent used to mean off; `false` is now written
  explicitly. The editor canvas node still appears only for `true`, so no existing diagram changes
  in the editor.
- **Author overrides**: in the DiagramPanel each entry can be renamed or hidden. Overrides live
  on the `Diagram` (`legendOverrides`), keyed by signature, and apply to both the overlay and the
  node. An override whose signature disappeared is kept and applies again if it comes back.
- **Technology colours**: in the DiagramPanel the author picks each technology's colour (palette
  or any colour) or none; one undo step per choice.
- **"Colour the rest automatically" shortcut**: in the DiagramPanel, writes `style.color` from an
  8-colour palette — one colour per distinct `technology` (trimmed, case-insensitive) — to
  connections that have no colour yet. Shows how many connections change and asks to confirm;
  one undo step.
- **The legend node** (`LegendNode`) uses the new communication section in place of today's
  sync/async section. Boundary-type and domain sections stay, in the node and the overlay.

## Capabilities

### New Capabilities

- `diagram-legend`: what a diagram's generated legend says, when and where it is shown (editor
  node, VIEW overlay), how the author adjusts it, and how the reader interacts with it. The
  elements section (phase 2) will extend this capability.

### Modified Capabilities

(none — no existing spec describes the legend; the new embed message is specified in
`diagram-legend`)

## Non-Goals

- An elements section (structural types, cloud families, diagram-kind roles) — phase 2.
- Colouring edges by `kind` automatically, or changing how any diagram renders without an
  explicit author action.
- Filtering (hiding) edges from the legend.
- A side panel in VIEW.
- Hand-made legend entries, reordering entries, or editing the legend inside VIEW.
- Merging technology synonyms ("HTTPS" and "HTTP" stay distinct).
- PNG/SVG/GIF export — not on `main` yet; this change only guarantees that the editor node, which
  such export will capture, says what the overlay says.

## Impact

- **Domain** (`src/features/diagram`): `utils/legend.ts` (model and signature computation),
  `model/diagram.types.ts` (tri-state `showLegend`, `legendOverrides`), `slices/diagram.slice.ts`
  (`setShowLegend`, `setLegendOverride`, `colorConnectionsByTechnology`), the store's action list
  and the history-coverage guard.
- **Canvas** (`src/features/canvas`): `core/legendNode.ts`, `nodes/LegendNode.tsx`
  (`LegendContent` decoupled from where it is shown), `core/projectDiagram.ts` (the viewer stops
  appending the node), `panels/ElementPanel/DiagramPanel.tsx` (tri-state control, rename/hide,
  colour shortcut).
- **Viewer** (`src/features/viewer/components`): a new `ViewerLegendOverlay`, edge highlight in
  `ViewerCanvas`.
- **Embed** (`src/embed`): a `STRUCTURA_LEGEND` message in `protocol.ts`; collapsed default in
  `EmbedPreview`.
- **Persistence**: new fields round-trip through `IStoragePort`, the share link and folder sync
  (`workspace-folder-sync-equality.ts` compares `showLegend` / `legendOverrides`).
- **i18n**: new strings in `en` and `pt-BR`.
- No new dependencies.
