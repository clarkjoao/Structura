# Design

## 1. The model

`ConnectionDirection = "unidirectional" | "bidirectional" | "backward" | "reverse"`.

- `"backward"`: new. `markerStart = ArrowClosed`, `markerEnd = None`.
- `"reverse"`: stays in the union **only** as the legacy value the v16 migration turns into a swap.
  Do not reuse it for the new meaning: `hasLegacyConnectionSemantics` in
  `infrastructure/persistence/migrations.ts` and `migrateConnectionSemantics` rewrite every
  `"reverse"` on every load, so a new `"reverse"` would be undone at the next open. That is why the
  new value has its own name.
- `Connection.direction` is not written when it is the default (`"unidirectional"`, absent), as
  today.

`getEffectiveConnectionStyle` (`connection-defaults.ts`) is the single place that turns direction
into arrowheads, and it already has a `reverse` row. Add `backward` with the same markers, and make
the lookup total: `DIRECTION_MARKERS[direction] ?? DIRECTION_MARKERS.unidirectional`. Today an
unknown string makes `fromDirection` undefined and the next line throws; a peer or a file from a
newer build must never be able to do that to the canvas.

An explicit `style.markerStart` / `markerEnd` still wins over the direction (the marker quick
action). That precedence is unchanged and is why swap (§3) has to mirror the style.

## 2. What the arrow does **not** do

The flow is a drawing setting. It is not read by: handle selection and `connectionDerivations`,
`handleOrder`, ELK ranks and routes, `canBeConnectionSource` / `canBeConnectionTarget`, flow
steps (`FlowStep.connectionId`), `remapEdgeEnds`-style helpers, collab ownership. A test per area
asserts that changing the flow changes nothing in it (`edges/connectionDerivations.fixedSides.test.ts`
already locks the sides; extend it).

## 3. Swap keeps the picture

`swapConnectionEnds(conn, target)` (shared with the migration of `"reverse"`) gains a parameter
or a sibling `swapConnectionEndsKeepingArrows`; decide by which is smaller, but the migration must
keep exactly its current behaviour (a migrated `"reverse"` becomes a swapped, **unidirectional**
connection, and the tests in `persist.connection-semantics-migration.test.ts` stay green).

For the panel's swap (`swapConnectionDirection` in `connections.slice.ts`):

| Before                                | After                                |
| ------------------------------------- | ------------------------------------ |
| `direction` absent / `unidirectional` | `backward`                           |
| `backward`                            | `unidirectional` (written as absent) |
| `bidirectional`                       | `bidirectional`                      |
| `style.markerStart` / `markerEnd` set | the two exchanged                    |

Swap stays one undo step (`pushHistory` once; the existing history guard test covers it).

## 4. Surfaces

- **`ConnectionPanel`**: the pills row is "Data flow" with `→ to the target`, `← to the source`,
  `↔ both`. The value shown is the stored one (`backward` is its own pill; `reverse` reads as
  `unidirectional`, as now). Read-only mode already shows the chosen label as text.
- **`MultiEdgePanel`**: the same three pills; "mixed" shows no pill selected, as for the other
  rows (`connectionPatches.ts` gets a `flowPatch(conn, direction)` next to `interactionPatch`).
- **`ConnectionsTab`** (the node's Connections tab): each row gets a small arrow glyph for its
  flow **relative to this node** (data coming in `←`, going out `→`, both `↔`), and a button
  "Turn the arrow" that flips `unidirectional` ⇄ `backward` (bidirectional is left alone: turning
  it is meaningless). Rows keep their In / Out grouping, which stays about the stored ends. The
  button is a write control: absent in read-only mode (spec `viewer-side-panels`).
  The glyph is shown in read-only mode too, since it is what the reader came to see.
- **Legend**: entries are keyed by `edgeSignature`; confirm it includes the markers (so a backward
  edge is its own entry only when it is drawn differently) and add a test.
- **Mermaid export**: unchanged. `exportMermaid` writes each flow as a _sequence_ of messages from
  caller to callee (`flow-mermaid.ts` reads `sourceId` / `targetId`, swapped only for a response):
  that is the relation, which the data flow does not move. Pointing messages along the data flow
  would turn a call from a consumer into a message from the broker, which is not what happens.
  draw.io uses the resolver and follows the arrow.
- **Edge toolbar**: `SelectedEdgeToolbar` shows the effective arrowheads and writes through
  `markerChangePatch` (`utils/connection-flow.ts`): a result that is one of the three flows is
  stored as the flow with nothing pinned; anything else is pinned on the style. This also fixes
  `MarkerCapsDropdown`, whose "filled arrow" option used the value `arrow-closed` while the enum
  is `arrowclosed`, so a pick was stored as an open arrow and the dropdown could not show it
  selected; `getEffectiveConnectionStyle` reads the old spelling as the filled arrow.
- **LLM** (optional, last): `tools.ts` / `prompt-builder.ts` / `serializer.ts` may accept and
  print `direction` ("unidirectional" | "backward" | "bidirectional"). Skip if it grows.

## 5. Compatibility

- Files and links written by this build carry `direction: "backward"`. An older build resolves
  the missing row to a crash, which is the reason for §1's total lookup; once it ships, older
  builds are the only ones affected. Nothing in the persistence schema changes, so there is no
  version bump and no migration step.
- Collaboration: a connection is part of the snapshot; the relay's allowlist is of **doc** fields
  (`isDocField`), not connection fields. No relay change; verify with the collab protocol tests.

## 6. Risks

- Users who dragged the old workaround (an arrow at the start via the marker action) keep their
  styled arrow, which wins over `direction`; the panel's pills would then not match what is
  drawn. Show a note in the panel when an explicit marker overrides the flow ("the arrowheads of
  this connection are set by hand"), with a "reset arrowheads" button that clears
  `style.markerStart/End`. Without it the control feels broken in exactly the case that started
  this change.
- `ConnectionsTab` is already long (536 lines); the row's flow button goes in the row component,
  not the tab.
