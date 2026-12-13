# Proposal

## Why

After `language-flow-shapes`, Mermaid parses flowcharts through the language contract, but two
gaps remain:

- **Flows are invisible to plugins.** `DiagramSnapshot` carries no flows and `ImportResult` cannot
  create one, so Mermaid cannot `serialize` (its export is the diagram's flows as
  `sequenceDiagram`s) nor `parse` a `sequenceDiagram`, and no plugin language can do either.
- **Mermaid has no everyday entry point** outside the Flows panel: pasting a Mermaid block on the
  canvas does nothing on a freehand diagram, and the Import modal offers only JSON and plugin
  formats.

## What Changes

- **Plugin API 1.25.0 (additive): flows and connection semantics.**
  - `DiagramSnapshot.flows`: each flow read only — name, description, entry step and its steps
    (kind, title, component, connection, note, description, payload and its direction, duration,
    async, next, branches, condition kind and label).
  - `PluginConnectionSnapshot.interaction` (`sync`/`async`) and `kind` (`call`, `event`,
    `command`, `dependency`, or null).
  - `PluginConnectionInput.key`, `interaction`, `kind`; `ImportResult.flows` with steps that point
    at component and connection keys (or existing ids). The import stays one undo step.
- **Mermaid `serialize`**: the diagram's flows as Markdown with one `sequenceDiagram` block per
  flow — the same text as the existing Mermaid export.
- **Mermaid `parse` of `sequenceDiagram`**: participants, connections with their interaction, and
  the flow with its branches, through the existing sequence parser.
- **Paste**: a Mermaid block (or any language text a registered language with `parse` recognises)
  pasted on the canvas is imported where the guided kind does not take it, then laid out.
- **Import modal**: a "Mermaid" format next to JSON — paste text or pick an `.mmd` file. In the
  editor it imports into the open diagram; on the dashboard it creates a diagram first.

## Non-Goals

- More Mermaid diagram types (architecture-beta, C4, erDiagram…): the next change, informed by the
  survey of the Mermaid documentation.
- The diagram's reading direction from a `flowchart TD` header through the contract.
- Writing flows from plugins outside an import (`applyChanges`).

## Capabilities

### Modified Capabilities

- `language-contributions`: Mermaid gains `serialize` and sequence `parse`; paste and the Import
  modal reach languages.
- `plugin-system`: API 1.25.0.

## Impact

- `plugin.types.ts`, `snapshots.ts`, `import-graph.ts`, `run-plugin-import.ts`; synced plugin types.
- `store/slices/generated-graph.slice.ts` (edges with keys and semantics, flows).
- `diagram/utils/flow-mermaid.ts` (narrower parameter types, no behaviour change).
- `languages/mermaid/` (`serialize.ts`, `parse.ts`), `canvas/hooks/useCanvasMediaPaste.ts`,
  `pages/ImportModal.tsx`. i18n en + pt-BR. No persistence schema change.
