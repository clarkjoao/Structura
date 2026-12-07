# Tasks

## 1. Legend model: signatures and names (domain)

- [x] 1.1 Add `edgeSignature(connection, components)` to `src/features/diagram/utils/legend.ts` (applies `withPodLinkStyle` + `getEffectiveConnectionStyle`, serialises colour/stroke/width/animated/markers); verify with unit tests for colour split, identical styles sharing a key, and the pod-link case
- [x] 1.2 Replace `interactions` with `communication: LegendCommunicationEntry[]` in `LegendModel` and `buildLegend` (count, kinds, technologies normalised trim + case-insensitive keeping the first spelling, interactions, sample; ordered by count desc then key); update `isLegendEmpty` and `legend.test.ts`; verify `npm run test -- legend` passes, including the "hidden connections do not count" scenario
- [x] 1.3 Add a pure `legendEntryName(entry, override, t)` (override → "kinds · technologies" with max 2 + "+N" → interaction name) and `applyLegendOverrides(model, overrides)` returning `{ visible, hidden }`; verify unit tests cover every naming scenario in the spec
- [x] 1.4 Add a parity test that builds edges via `buildEdge` and entries via `buildLegend` from shared fixtures and asserts equal signatures ⇔ equal drawn stroke/colour/markers; verify it passes and fails when one side is altered

## 2. Diagram fields and store actions

- [x] 2.1 Make `Diagram.showLegend` tri-state (doc comment) and add `legendOverrides?: Record<string, { label?: string; hidden?: true }>` in `diagram.types.ts`; verify `npm run typecheck`
- [x] 2.2 Change `setShowLegend(diagramId, value: boolean | undefined)` (deletes the field for `undefined`, writes `false` explicitly) and add `setLegendOverride(diagramId, key, patch)` (drops empty overrides and an empty map, calls `touchDiagram`); register both in the store action list and as view preferences in `history-coverage.guard.test.ts`; verify slice tests and the guard pass
- [x] 2.3 Add `planTechnologyColors(connections)` plus a `TECHNOLOGY_PALETTE` of 8 colours with contrast ≥ 3:1 on both themes' background, and the `colorConnectionsByTechnology(diagramId)` action (one `pushHistory`, only uncoloured connections with a technology); verify unit tests for case-insensitive grouping, skipping coloured connections, determinism, the repeat count, and a single undo restoring all
- [x] 2.4 Compare `showLegend` and `legendOverrides` in `diagramsEqualForFolderSync`; extend `connection-semantics-roundtrip.test.ts` (or a sibling) with `showLegend: false` + an override round-trip through save/reopen and the share-link encode/decode; verify the tests pass

## 3. Editor node and shared legend content

- [x] 3.1 Refactor `LegendContent` (`nodes/LegendNode.tsx`) to render the visible communication entries (a sample SVG line with colour/dash/width/markers, the resolved name, the full technology list as `title`) plus the existing boundary/domain sections, with a `layout: "stack" | "rows"` prop for node versus overlay; verify a component test renders the sample markers for a bidirectional entry
- [x] 3.2 Keep the editor node gated on `showLegend === true` and fed with overrides applied (`legendNode.ts`, `useCanvasNodes.ts`); remove `projectLegendNode` from `projectDiagram` (viewer path); verify `readWriteParity.test.tsx` is updated and that an untouched old diagram still projects no legend node in the editor

## 4. DiagramPanel controls

- [x] 4.1 Replace the legend switch with a three-option control (Auto / Always / Never) wired to `setShowLegend`; verify `DiagramPanel.test.tsx` covers each option writing the right value
- [x] 4.2 List all entries (visible and hidden) with an inline rename input (empty restores the generated name) and a hide toggle wired to `setLegendOverride`; verify panel tests for rename, clear and hide
- [x] 4.3 Add the "Colour by technology" action: disabled with a reason when the plan is empty; a confirmation showing the count and the >8 "colours repeat" warning; apply on confirm; verify panel tests for disabled, count, warning and apply
- [x] 4.4 Add every new string (panel, legend names, interaction fallbacks, overlay labels) to `en.json` and `pt-BR.json`; verify the i18n coverage test and a pt-BR render of the "Assíncrona" fallback

## 5. VIEW overlay and highlight

- [x] 5.1 Create `ViewerLegendOverlay` (top-left, offset by `RAIL_W` during a reading, collapsible to one button, collapse remembered under `structura.viewer.legend.<surface>` with try/catch, entries as focusable buttons with `aria-pressed`); verify component tests for collapse persistence, throwing storage, and keyboard focus
- [x] 5.2 Render it from `ViewerCanvas` with the visibility rules (`false` hides it; absent needs ≥2 visible entries; `true` always shows it), plus `surface` and `forced` props; verify `viewer-reading.test.tsx` (or a new `viewer-legend.test.tsx`) covers auto with 2 entries, auto with 1, never, always, and no legend node on the canvas
- [x] 5.3 Implement the highlight: `highlightKey` state (hover beats pin), the `legend-hit`/`legend-dim` classes on the read-projected edges via a memoised `connId → signature` map, CSS in `ViewerCanvas.css`, Esc clearing only a pin, and highlight disabled and pinned cleared while `readingFlow` is set; verify tests for hover, pin + Esc, keyboard focus, and reading clearing the pin
- [x] 5.4 Check that the overlay does not overlap the controls, the flow invite or the rail in the running app (`npm run dev`, shared link with a reading open, and a narrow embed width); record a screenshot of each in the PR

## 6. Embed

- [x] 6.1 Add `LEGEND = "STRUCTURA_LEGEND"` with `{ mode: "open" | "collapsed" | "off" }` to `src/embed/protocol.ts` and `readEmbedMessage` (malformed → null); verify protocol tests for valid modes and for `"maybe"`
- [x] 6.2 In `EmbedPreview`, pass `surface="embed"` and the forced mode from the message to `ViewerCanvas`, with `showLegend: false` winning over `open`; verify an embed test for the collapsed default, `off`, and `false` beating `open`; document the message where the embed protocol is documented (`src/embed/` README or the VSCode extension docs)

## 7. Integration

- [x] 7.1 Run `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run test` and `npm run cycles:check`; verify all pass
- [x] 7.2 Walk through the spec in the running app: an old diagram in the editor (unchanged), the same one shared (auto overlay), rename/hide reflected in the overlay, colour-by-technology then undo, and the embed collapsed then forced off; record the result in the PR description

## 8. Per-technology colours

- [x] 8.1 Add `technologyColorRows` (shared / none / mixed per technology) and `isHexColor` to `technology-colors.ts`, plus the `setTechnologyColor(technology, color | null)` action (one `pushHistory`, removes only `color` from the style); verify unit and slice tests for spelling-insensitive grouping, clearing, refusing a malformed colour, and one undo
- [x] 8.2 Add `TechnologyColors` to the DiagramPanel legend section: a row per technology with a palette popover, a free colour committed on the native `change`, and "No colour"; the automatic shortcut now colours only what is left; verify DiagramPanel tests for palette pick, free colour (input does not write, change does), clear, and the disabled shortcut
