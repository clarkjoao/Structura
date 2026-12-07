# Design

## Context

- `buildLegend(components, shownIds, connections)` (`src/features/diagram/utils/legend.ts`) is pure
  and returns `{ boundaryTypes, domains, interactions }`. `projectLegendNode(view, showLegend)`
  (`src/features/canvas/core/legendNode.ts`) turns it into a React Flow node placed under the
  diagram. The editor (`useCanvasNodes`) and the viewer (`projectDiagram`) both append that node.
- An edge's drawn style is decided in two pure steps: `withPodLinkStyle(connection, components)`
  (`diagram/utils/k8s-pod.ts`), then `getEffectiveConnectionStyle(conn)`
  (`diagram/model/connection-defaults.ts`) for stroke, width, markers and animation, while the
  colour is `conn.style?.color`. `buildEdge` reads exactly these. The connection `kind` never
  affects colour.
- The viewer renders through `ViewerCanvas` → `useReadDiagramFlow` → `projectReadDiagramView`, and
  the embed (`EmbedPreview`) reuses `ViewerCanvas`. Embed messages are parsed defensively in
  `src/embed/protocol.ts` (`readEmbedMessage`).
- `setShowLegend` is a "view preference": it is exempt from history in
  `history-coverage.guard.test.ts` and writes only `true` (it deletes the field for off).
- The share link encodes the whole `Diagram`. Folder sync skips writes based on
  `diagramsEqualForFolderSync`, which compares `updatedAt` (bumped by `touchDiagram`).

## Goals / Non-Goals

**Goals:**

- A single pure function owns the "signature" and naming rules, and the canvas, panel and overlay
  only read its output. This is what makes the node and the overlay say the same thing.
- The highlight is a projection-time class on edges, not a store write.

**Non-Goals:**

- No change to `buildEdge` or to how any edge is drawn.
- No new store slice for the reader's overlay state.

## Decisions

### 1. The signature is derived from the same functions the canvas draws with

`edgeSignature(connection, components)` (domain, `utils/legend.ts`) applies `withPodLinkStyle` and
then `getEffectiveConnectionStyle`, and serialises
`color(lowercased | "default") | strokeStyle | strokeWidth | animated | markerStart | markerEnd`
into a stable string key. `buildLegend` groups the shown connections by that key and collects, for
each group, its count, its kinds, its technologies (normalised key → first spelling), its
interactions and its sample style.

_Alternative:_ derive the signature from the projected React Flow `Edge`. Rejected because the
projected edge already carries transient overlays (opacity, flow, compare) that must not split
entries, and because the domain layer cannot import the canvas.

_Risk:_ if someone later changes `buildEdge` to draw something the effective style does not
express, the legend drifts. Mitigation: a parity test builds edges and legend entries from the same
fixtures and asserts that equal signatures ⇔ equal drawn stroke/colour/markers.

### 2. Model shape

```ts
interface LegendCommunicationEntry {
  key: string;                 // the signature
  sample: { color?: string; strokeStyle; strokeWidth; animated; markerStart; markerEnd };
  count: number;
  kinds: ConnectionKind[];
  technologies: string[];      // display spellings, deduped case-insensitively
  interactions: ConnectionInteraction[];
}
interface LegendModel {
  boundaryTypes: …;            // unchanged
  domains: …;                  // unchanged
  communication: LegendCommunicationEntry[];   // replaces `interactions`
}
```

Naming is a separate pure function, `legendEntryName(entry, override, t)`, so i18n stays out of the
domain model. It returns, in order: the override label, the generated "kinds · technologies"
string, or the interaction name.

`applyLegendOverrides(model, overrides)` returns `{ visible, hidden }`. The panel lists both, while
the node, the overlay and the auto threshold use only `visible`.

### 3. Diagram fields

- `showLegend?: boolean`. Absent means auto, `true` always, `false` never. `setShowLegend(diagramId,
value: boolean | undefined)` deletes the field for `undefined`. Old data needs no migration:
  absent was "off" and keeps the editor unchanged, because the editor node still requires `true`.
  The only visible change for old diagrams is the auto overlay in VIEW, which is the point of the
  change.
- `legendOverrides?: Record<string, { label?: string; hidden?: true }>`. An override is removed
  when it becomes empty, and the field is removed when it has no entries, so an untouched diagram
  hashes as before.
- Both are view preferences in the history guard, like `setShowLegend` today (renaming is not a
  diagram edit). Both call `touchDiagram` so folder sync writes. `diagramsEqualForFolderSync`
  gains both comparisons for completeness.
- Overrides are not cleaned up when their signature disappears. They are tiny, and keeping them is
  what makes undo restore the name (spec: "Overrides follow the signature"). The cleanup on save
  mentioned in the grill log is dropped: no save hook exists that could do it without surprising
  undo.

### 4. Colour by technology

The `colorConnectionsByTechnology(diagramId)` slice action calls `pushHistory` once, then sets
`style.color` on every connection that has a non-blank technology and no colour. Colours come from
`TECHNOLOGY_PALETTE` (8 entries) in order of first appearance of each normalised technology, so
the result is deterministic; palette colours already used by a connection go last, so a new
colour does not look like an existing one (found in the walkthrough: gRPC got HTTP's blue). A pure `planTechnologyColors(connections)` returns
`{ assignments, technologyCount }`. The panel uses it for the count, the "colours repeat" warning
and the disabled state, and the action applies it. The palette is chosen and checked against both
themes during implementation (contrast ≥ 3:1 against `--background` in light and dark).

### 5. Where the node is drawn

`projectDiagram` (viewer path) stops appending `projectLegendNode`. `useCanvasNodes` (editor)
keeps it, gated on `showLegend === true`. `LegendNode` renders `LegendContent` with the visible
entries.

### 6. The VIEW overlay

`ViewerLegendOverlay` is rendered by `ViewerCanvas` as an absolutely positioned child of
`.viewer-canvas`, outside the React Flow viewport (not a `ViewportPortal`), so it is fixed to the
screen.

- Position: top-left, offset by `RAIL_W` while a reading is open. The flow invite sits bottom-centre
  and the controls bottom-left, so top-left collides with neither.
- Props: `legend`, `defaultCollapsed`, `forced?: "open" | "collapsed" | "off"`, `surface: "share" |
"embed"`, `highlightDisabled`, `onHighlight(key | null)`.
- Visibility: `showLegend === false` or `forced === "off"` hides it. With `showLegend` absent, it
  needs two or more visible entries.
- Collapse memory: `localStorage` key `structura.viewer.legend.<surface>`, read and written in
  try/catch, with the surface default as the fallback.
- Layout: wrapped horizontal rows as in the reference, capped at `max-w-[min(90vw,48rem)]`, with
  the boundary/domain rows after the communication row. Entries are buttons (keyboard focusable,
  `aria-pressed` when pinned).

`EmbedPreview` passes `surface="embed"` (collapsed default) and the forced mode from the new
`STRUCTURA_LEGEND` message. `readEmbedMessage` accepts only the three modes. A host mode is
applied when it changes; the reader may collapse or expand afterwards. The editor's `previewMode`
shows no overlay (it is the author's preview, not a reader's).

### 7. Highlight

The `ViewerCanvas` keeps `highlightKey` state (hover wins over pinned). After the read projection
it maps the edges: an edge whose signature equals the key gets the `legend-hit` class, and every
other edge gets `legend-dim`. `ViewerCanvas.css` dims through opacity on `.legend-dim` and thickens
the stroke on `.legend-hit`. Signatures per edge come from a `Map<connId, key>` built with the
legend, memoised on the view. During a reading (`readingFlow` set) `highlightKey` is forced to
`null` and the overlay gets `highlightDisabled`. Esc is handled only when a pin exists, so it does
not steal Esc from the rail or search.

_Alternative:_ reuse `HIGHLIGHT_STROKE` / selection. Rejected because selection has meaning (the
edge click opens details) and the highlight must not change it.

## Risks / Trade-offs

- [Auto overlay appears on every existing shared diagram with 2+ signatures] → Intended, but it
  must not hide content. The top-left position plus a collapse that is remembered keeps the cost to
  one click. An author who does not want it sets `false`.
- [Signature keys are style-derived strings, so a palette tweak in `getEffectiveConnectionStyle`
  defaults orphans overrides] → Acceptable: the names fall back to generated ones and nothing
  breaks. The parity test flags such a change.
- [Dimming edges with CSS classes can conflict with the flow-reading opacity] → Highlight is
  disabled while reading (decision 7).
- [The embed's graph (`PluginConnectionInput`: source, target, label) carries no interaction,
  technology or colour, so every edge in the VSCode preview shares one signature and the
  automatic legend does not appear there today] → Accepted for this change: the overlay, the
  collapsed default and `STRUCTURA_LEGEND` are in place and tested through `ViewerCanvas`. Making
  the preview's legend useful needs those fields on the importer graph (a plugin API change), as
  a follow-up.
- [Long technology lists make wide rows] → The name caps at two technologies plus "+N", and the
  full list goes in the entry's `title` tooltip.

## Migration Plan

No data migration: the new fields are optional and absent on old data. To roll back, revert the
change. Diagrams saved with `showLegend: false` or `legendOverrides` keep loading on the old build,
because unknown or false fields were already tolerated (`showLegend` was read as
`=== true`).
