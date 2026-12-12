# Tasks

How to use this file: A first (model, small, everything depends on it); B, C and D can then run in
parallel (they touch disjoint files); E last. Read `design.md` and
`specs/connection-data-flow/spec.md` first. Every block ends with `npm run typecheck`,
`npm run lint`, `npm run test`, `npm run cycles:check` and `npm run format:check` green. Never use
`any`; every string in both `en.json` and `pt-BR.json`.

## A. Model

- [ ] A.1 `connection.types.ts`: add `"backward"` to `ConnectionDirection`, document `"reverse"` as legacy-only. `connection-defaults.ts`: add the `backward` row and make the lookup total (`?? unidirectional`). Verify: `connection-defaults.test.ts` for the three rows, the unknown value, and an explicit `style.markerStart` still winning
- [ ] A.2 Swap keeps the picture (`design.md` §3): extend `swapConnectionEnds` (or add a sibling) and `swapConnectionDirection`; the v16 migration keeps its behaviour. Verify: `swap-connection.test.ts` for the table, the style exchange and one undo step; `persist.connection-semantics-migration.test.ts` unchanged and green
- [ ] A.3 Prove the arrow moves nothing: a test that changes the flow and asserts source, target, sides, `handleOrder` and the edge layout are identical (extend `connectionDerivations.fixedSides.test.ts` or add `connection-flow.invariants.test.ts`)

## B. Panels (needs A)

- [ ] B.1 `connectionPatches.ts`: `flowPatch(conn, direction)`. `ConnectionPanel.tsx`: the "Data flow" row with three pills (labels in i18n), the "set by hand" note and "Reset arrowheads". Verify: `ConnectionPanel.test.tsx`
- [ ] B.2 `MultiEdgePanel.tsx`: the same three pills, none chosen on mixed. Verify: `MultiEdgePanel.test.tsx`
- [ ] B.3 `ConnectionsTab.tsx` row: the flow glyph relative to the node and the "Turn the arrow" button (hidden read-only, glyph kept). Put the row in its own component. Verify: `ConnectionsTab.test.tsx` incl. read-only (`readOnly.test.tsx` must still find no write control)

## C. Exports and legend (needs A)

- [ ] C.1 `export-mermaid.ts`: backward edges written from the node the data leaves. Verify: `export-mermaid.test.ts`
- [ ] C.2 Tests that the legend sample and the draw.io edge carry the arrowhead at the source for `backward` (`legend.test.ts`, `to-export-model` / `edge-builder` tests); the legend only splits an entry when the arrowheads differ

## D. LLM (optional, needs A)

- [ ] D.1 `tools.ts` / `prompt-builder.ts` / `serializer.ts` accept and print `direction`. Skip if it grows beyond a few lines

## E. Docs and checks

- [ ] E.1 i18n en + pt-BR; `CHANGELOG.md`; `docs/features.md` line "Direction: unidirectional, bidirectional, reverse" becomes the three data flows
- [ ] E.2 Collaboration: confirm with the protocol tests that a connection patch carrying `direction: "backward"` is accepted (it is a snapshot field, not a doc field)
- [ ] E.3 Manual check in `npm run dev`: ECS → Kafka and consumer → Kafka with the arrow turned toward the consumer; swap on both; a hand-marked arrowhead; node panel button. Verify: describe in the PR
- [ ] E.4 `npm run build`
