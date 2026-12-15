# Structura — Guide for AI Coding Agents

Canonical project context for AI tools (Claude Code, Copilot, …). This file is the
single long-form reference.

## What it is

Open source C4-model architecture diagramming SPA. No backend and no database:
all state is client-side (IndexedDB, localStorage as fallback, and optionally a local folder via the
File System Access API). A small optional Node server in `server/` provides the
collaboration relay only; `mcp/` is an MCP server that bridges AI agents to the open tab over
loopback (ADR-0016); `go-server/` is the same relay in Go, long-lived (ECS, Kubernetes) or
serverless (AWS Lambda + API Gateway), see ADR-0012.

## Tech stack

- React 18 + TypeScript (**strict mode — keep it green**)
- Vite (`@vitejs/plugin-react`), dev server on port 8080
- Zustand + Immer for global state (slice-based store)
- React Flow (`@xyflow/react` v12) for the canvas
- Tailwind CSS + shadcn/ui (regenerate shadcn components via CLI, don't hand-edit `src/components/ui/`)
- lucide-react for icons
- react-i18next — locales `en` and `pt-BR` (pt-BR is the fallback)
- Vitest (unit) + Cypress (`cypress/e2e/stress-*`) for tests
- Prettier (printWidth 100) — CI enforces `npm run format:check`

## Commands

```
npm run dev          # vite dev server (port 8080)
npm run typecheck    # the type gate: checks src and vite.config.ts
npm run lint         # eslint
npm run format       # prettier --write
npm run test         # vitest run
npm run cycles:check # CI gate: no import cycles
npm run build        # npm run typecheck && vite build
npm run build:embed  # dist-embed/: embed.html (graph preview) and embed-editor.html
```

`npx tsc --noEmit` at the root checks `src`, because the root tsconfig is the
app project. It does **not** cover `vite.config.ts`, which is a project of its
own so it can be checked against a Node lib with no DOM — `npm run typecheck`
runs both, and is the gate CI runs. The plugins under `plugins/` have their own
`typecheck` scripts that no workflow calls, and so does the VSCode extension under
`extensions/vscode-opscr` (which loads `dist-embed`).

## Folder structure

```
src/
├── features/
│   ├── diagram/            # domain layer — types, guards, Zustand store (slices/selectors,
│   │                       # custom icon store), utils. No React/JSX here
│   ├── canvas/             # React Flow UI — nodes, edges, toolbar, panels, hooks, flow mode
│   ├── elements/           # element registry — what canvas types exist (ElementDescriptor,
│   │                       # CloudFamilyDefinition, families/, bootstrap). Single owner; see ADR-0010
│   ├── cloud/              # derived view of the element families: icon resolvers + AWS/GCP/Azure catalogs
│   ├── collaboration/      # live sessions: protocol client, store bridge, presence, locks
│   ├── element-presets/    # user-saved presets (an existing type + pre-filled data)
│   ├── integrations/       # external tool integrations (GitHub, DefectDojo)
│   ├── languages/          # text-language registry and service (ADR-0015); Mermaid built in
│   ├── agent-bridge/       # the tab's end of the MCP bridge (ADR-0016): protocol, client, handlers
│   ├── llm/                # diagram assistant (chat UI, patch parser, suggestions)
│   ├── plugins/            # plugin system (manifest, loader, registries, StructuraPlugin API)
│   └── viewer/             # read-only shared-diagram viewer
├── infrastructure/
│   ├── persistence/        # IStoragePort, IndexedDb/LocalStorage/FileSystem/InMemory adapters, folder sync (bidirectional)
│   └── i18n/               # i18next setup + locales
├── embed/                  # embed.html / embed-editor.html entries and their postMessage protocols
├── pages/                  # route-level components (all lazy-loaded from App.tsx)
├── components/             # shared UI (shadcn/ui under components/ui/)
├── lib/                    # export-service (drawio/mermaid/json), catalogs, utils
└── fixtures/seeds/         # demo workspace content (Portuguese demo data is intentional)
```

## Hard rules

- **Diagrams read along their declared axis, and handles enforce it** (ADR-0013):
  left to right by default, top to bottom when `Diagram.direction` is `"TB"`. On
  every node the input side (left, or top) is input only and the output side
  (right, or bottom) is output only, whatever the node's position. An edge leaves
  its source on the output side and arrives at its target on the input side —
  always. Never derive the side from the node geometry: the diagram's declaration
  and the edge state the sides, position only complements them. Moving a node must
  not rewire the edges already drawn, and a deliberate back-edge (loop, retry,
  write-back to a store drawn further back) must keep reading as one. Same contract
  as draw.io. This outranks layout metrics — improve a crossing count by routing or
  placement, never by flipping a side. Node renderers take their sides from
  `useHandleSides()` only (guarded by `nodes/handleSides.guard.test.ts`); locked by
  `edges/connectionDerivations.fixedSides.test.ts` in both directions. One declared
  extension: the flowchart shapes (`verticalSides` in their handle spec) also have
  the cross axis — top in / bottom out left to right, left in / right out top to
  bottom. The side is still the edge's own — stored as an absolute
  `Connection.sourceSide`/`targetSide` when the user draws from or to those
  handles, absent by default — and is never derived from geometry. Top-to-bottom
  layouts run the left-to-right pipeline on the mirrored graph (`layout/axis.ts`);
  do not fork the layout readers per axis.
- **One layout engine and one placement: `features/canvas/layout`** (ELK, the Arrange, the
  automatic mode's incremental placement, the sizes by type). No other module, plugin or extension
  imports, configures or depends on `elkjs`, or sizes and places elements itself. Plugins place
  through `api.layout.place` (API 1.21; `api.layout.arrange` is the bare engine); the embed answers
  `STRUCTURA_PLACE` with the same implementation, which is how the VSCode extension places. Never
  add a copy for a channel that "cannot import the host" — route it through one of those instead.
  Locked by `layout/singleEngine.guard.test.ts`.
- **The host knows no architecture text language** (ADR-0015). A language — Mermaid built in,
  opscr and CALM as plugins — is a `LanguageContribution` registered through
  `features/languages/registry.ts`, and surfaces ask the registry or `features/languages/service.ts`,
  never a language's module. Language plugins live in their plugins: opscr's projection
  (`opscr-mapping`) is `plugins/structura-plugin-opscr/src/opscr-mapping` (the VSCode extension
  copies it from there), and `src/` imports no language plugin and no language package
  (`features/plugins/language-plugins-out-of-host.guard.test.ts`; a new language plugin adds
  itself to its list). What the app offers a language is the plugin API and the embed protocol.
- **Type guards, not raw strings**: `isPanelComponent(c)` / `isPanelType(t)` from
  `@/features/diagram` — never `c.type === "panel"`.
- **No hardcoded user-visible strings**: always `t("key")` with entries in both
  `en.json` and `pt-BR.json`.
- **Language policy**: code, comments, and commit messages in English; UI strings
  through i18n; seed/demo content may stay Portuguese.
- **No `any` / no `as unknown as`**: strict mode is on; use guards or fix the types.
- **Custom nodes are typed**: `NodeProps<Node<MyNodeData>>` where `MyNodeData` is a
  `type` alias (interfaces don't satisfy React Flow's data constraint).
- **New node types go on the element registry**, never on `NODE_TYPE_REGISTRY`: a
  built-in shape is an `ElementDescriptor` under `features/elements/`, a catalog pack is
  a `CloudFamilyDefinition` + `registerCloudFamily`, and both register from
  `features/elements/bootstrap.ts`. `NodeTypeDescriptor` / `registerDescriptor` in
  `features/canvas/nodes/node-types/` is for **plugin** render descriptors only.
  See [ADR-0010](docs/adr/0010-element-registry.md) and
  [docs/guides/adding-a-node-type.md](docs/guides/adding-a-node-type.md).
- **Cloud service ids persist as `cloudServiceId`**, written only through
  `cloudServiceIdWrite()` / `cloudServiceIdClearingPatch()` and read through
  `resolveCloudServiceId` (all in `features/diagram/model/cloud-service-id.ts`). It is **not**
  `BaseComponent.serviceId`, which is the business service catalog. There is no build or
  runtime flag: the build gate was removed at the F6b cutover (ADR-0010), and
  `cloud-service-id.write-gate.test.ts` fails the suite if another source file emits the field.
- **Store changes go through slices** (`features/diagram/store/slices/*`); mutating
  actions that change structure must call `pushHistory` for undo/redo. Persisted
  schema changes need a migration in `persist.config.ts` (bump `PERSIST_SCHEMA_VERSION`).
- **`batchUpdateNodeLayouts` writes no history, deliberately.** It writes a whole
  batch of re-measured node dimensions in a single transaction, and skips
  `pushHistory` for the same reason single-node `updateNodeLayout` does — writing
  many nodes at once does not make it an edit. React Flow re-measures through a
  `ResizeObserver`, so one store change can hand the canvas a dimension change per
  node on screen: that is the canvas reporting the size it just painted, not an
  edit the user made. Checkpointing it would put entries in the undo stack that
  the user never caused and cannot meaningfully undo, and writing the batch one
  `updateNodeLayout` at a time costs one `set()` each — every `set()` notifies
  every store subscriber and re-runs the canvas projection. Do not add a history checkpoint
  here, and do not split the batch, without a measurement that justifies it.
- **Persistence goes through `infrastructure/persistence/`** — the workspace through
  `IStoragePort`; preferences, caches, one-shot flags and integration secrets through
  `kvStorage` (`kvGetItem`/`kvSetItem`, `createZustandStorage()` for zustand `persist`,
  `readSecretItem` for tokens). Nothing else touches `localStorage`, `sessionStorage` or
  IndexedDB: ESLint (`no-restricted-globals`) enforces it outside that folder and tests (ADR-0007).
- **`@` alias** resolves to `./src`.
- Prefer incremental changes; leave the codebase simpler than you found it.
- **Significant features start with a spec** via OpenSpec in `openspec/`
  (`/opsx:propose` → apply → archive; see `openspec/config.yaml`); long-term
  decisions are recorded in `docs/adr/`.

## Architecture documentation

The rationale behind these rules lives in `docs/` — start with
`docs/architecture/vision.md` (platform direction) and
`docs/architecture/overview.md` (current structure). Subsystem docs are in
`docs/concepts/`, extension-point inventory in `docs/architecture/extension-points.md`,
and the element/node-type system in `docs/architecture/element-registry.md`.
When code and docs disagree, the code wins — fix the doc in the same PR.

## Known sharp edges

- `useLocalNodes` (canvas) keeps a local copy of nodes during drags and merges
  store updates back in; it is deliberate (drag performance) and fragile — don't
  refactor casually, it has tests.
- Canvas drag/store hot path: one `EdgeLabelRenderer` host, O(1) gesture
  indexes, referentially stable RF handlers, one store `set()` per gesture,
  identity caches for RF node/edge arrays. Do not reintroduce per-edge
  `EdgeLabelRenderer` / `useStore` for canvas-wide flags. Rules and remaining
  opportunities: `docs/concepts/canvas-hot-path.md`.
- Undo/redo stores diagram snapshots taken with Immer `current()` (structurally shared,
  not deep copies) with coalescing; bounded by `MAX_HISTORY_STEPS`.
- The `@/features/diagram` and `@/features/canvas` barrels couple the bundle
  graph; route chunks stay small only if always-mounted code (App shell, LLM
  chat) imports leaf modules directly instead of the barrels.
- The LLM feature is its own lazy chunk. Never snapshot `allElements()` at module
  scope inside it — the registry is empty there at chunk load, which shipped a
  production bug that every unit test passed. Call the registry at use time
  (inside the function, never in a top-level initialiser); `registry-snapshot.guard.test.ts`
  locks it.
