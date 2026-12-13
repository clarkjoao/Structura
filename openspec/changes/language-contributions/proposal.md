# Proposal

## Why

Structura should become where an architect sees and refines what an AI agent drew. Agents write
text well and place pixels badly, so the path goes through text languages the agent writes and
Structura validates, lays out and shows. Three languages matter: opscr (private, already a plugin),
Mermaid (public, spread through the core), and FINOS CALM (public, not supported yet).

Today the host has no notion of a "language":

- `ImporterContribution` / `ExporterContribution` are one-shot file actions. They cannot tell an
  agent whether a text is valid, where it is wrong or how to fix it, and they carry no description
  of the language for an agent to read.
- Mermaid recognition and import are hardcoded in several surfaces (`MermaidImportDialog`, the
  guided kind's `isMermaid`, the export format list).
- The opscr plugin built its own validation, text pane and skill bundling on private plumbing,
  because there was no contract for it.

An agent-facing surface (the Structura skill and MCP server that follow this change) must be able
to list languages, read how to write each one, validate text and show it, **without naming any
language**, so the private opscr never leaks into public code. ADR-0015 records the decision; this
change implements it.

## What Changes

- **`LanguageContribution` contract and registry** (`src/features/languages`): `id`, label,
  extensions, `detect`, `validate` (problems with a stable code, line, column, severity and fix
  hint), `parse` (the importer vocabulary: components, connections, warnings), optional
  `serialize`, and a Markdown `guide` for agents. Built-ins and plugins register through the same
  registry, validated loudly at registration.
- **Language service**: one host-side entry (`listLanguages`, `detectLanguage`, `validateText`,
  `importText`) that later surfaces (skill, MCP, embed) will call. Not exposed to plugins.
- **Mermaid as a built-in language** with `detect`, `validate` and `guide`, and no behaviour change.
  The flow import dialog takes its errors from the language's `validate`; the guided kind reads the
  shared header module. Mermaid has no `parse`/`serialize` yet: the importer vocabulary has no
  flow-node shapes and diagram snapshots carry no flows (see design §3), so its import and export
  keep their current paths.
- **Plugin languages appear in the import and export menus** from the same contribution: one with
  `parse` is offered as an importer, one with `serialize` as an exporter. No separate registration.
- **Plugin API 1.23.0**: `api.registerLanguage(contribution)` under the new capability
  `languages:register`. Additive.
- **opscr adopts the contract**: its importer and exporter become one language contribution, with
  `validate` mapped from opscr diagnostics and `guide` from the bundled opscr-architect skill.
- **The out-of-host guard is generalised**: `src/` imports no language plugin (opscr today, CALM
  next), replacing the opscr-only guard.

## Non-Goals

- The MCP server, the Structura skill and any embed message for languages (follow-up changes that
  consume the language service).
- The CALM plugin (follow-up; it is the contract's first new consumer).
- New diagram kinds (Value Stream, Context Map) and opening `registerDiagramKind` to plugins.
- Moving Mermaid out of the core. `Flow.mermaid` stays model data; the guided kind keeps its
  swimlane reader and "Copy as" formats.
- Widening the importer vocabulary (flow-node shapes, flows in `ImportResult` and
  `DiagramSnapshot`) so Mermaid can `parse` and `serialize` through the contract: a follow-up the
  MCP's `render` needs.
- Changing what any existing import, export, paste or copy produces.

## Capabilities

### New Capabilities

- `language-contributions`: the contract, the registry, the language service, Mermaid as a
  built-in language, languages in the import/export menus, the plugin API entry and the guard.

### Modified Capabilities

- `plugin-system`: API 1.23.0 and the `languages:register` capability.
- `guided-mermaid-interchange`: recognition goes through the language service (behaviour unchanged).
- `opscr-import`: the plugin registers one language instead of an importer and an exporter.

## Impact

- New: `src/features/languages/` (types, registry, service, `mermaid/`, bootstrap), registered
  from the app bootstrap next to the element and kind registries.
- `src/features/plugins/plugin.types.ts`, `plugin-api.ts`, `manifest-validation.ts`,
  `io-registry.ts` (derived importer/exporter entries), `use-plugin-contributions.ts`.
- `src/features/canvas/flow/MermaidImportDialog.tsx`, `src/features/diagram-kinds/guided/guided.mermaid.parse.ts`.
- `plugins/structura-plugin-opscr/src/index.tsx`, `manifest.json`, synced types.
- `src/features/plugins/opscr-out-of-host.guard.test.ts` → `language-plugins-out-of-host.guard.test.ts`.
- i18n en + pt-BR for new labels and Mermaid problem messages. No persistence schema, store
  action, history or collaboration change.
- Docs: `docs/architecture/extension-points.md`, `docs/adr/README.md` (ADR-0015 to Accepted when
  this merges), `CHANGELOG.md`, `AGENTS.md` hard rule generalised from opscr to language plugins.
