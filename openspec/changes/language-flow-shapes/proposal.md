# Proposal

## Why

`language-contributions` (ADR-0015) gave the host a language contract, but built-in Mermaid could
only `detect`, `validate` and document itself: the importer vocabulary a language's `parse`
returns (`PluginComponentInput`) accepts C4, panel, text, catalog and plugin types, so a
flowchart's nodes — `process-node` with a shape (decision, start, cylinder…) — would arrive as
`unknown`. Until Mermaid can `parse`, an agent surface (the MCP's `render`) cannot draw the
language agents write best through the contract.

## What Changes

- **Flowchart shapes in the import vocabulary** (plugin API 1.24.0, additive):
  `PluginComponentInput.type` keeps `"process-node"`, and `PluginComponentInput.flowShape` names
  its shape (`rectangle`, `diamond`, `start`, `cylinder`… the `FlowNodeShape` values). An unknown
  shape falls back to `rectangle`; a `flowShape` on another type is ignored.
- **The store's generated-graph path carries the shape** to `buildComponentForType`, so plugin
  imports, `applyChanges` adds and the embed preview draw the same shape.
- **Mermaid `parse`**: a `flowchart` becomes process nodes, subgraph panels and connections through
  the existing `parseMermaidFlowchart`, mapped to the importer vocabulary; `importText("mermaid", …)`
  works. Sequence, journey and swimlane are not parsed (sequence needs flows in `ImportResult`).
- A model-level list of shapes with a guard (`FLOW_NODE_SHAPES`, `isFlowNodeShape`), the one source
  the vocabulary check reads.

## Non-Goals

- Flows in `ImportResult` (Mermaid `sequenceDiagram` through the contract) and in `DiagramSnapshot`
  (Mermaid `serialize`). They are a larger plugin-API decision — which step fields a plugin sees,
  and connection intent in snapshots — taken in their own change.
- The diagram's reading direction from a `flowchart TD` header: the importer vocabulary has no
  diagram-level field; the guide says so.
- Connection styling from Mermaid (dotted, thick); the edge label is kept.
- Changing the Flows panel's own Mermaid import.

## Capabilities

### Modified Capabilities

- `language-contributions`: Mermaid gains `parse` for flowcharts.
- `plugin-system`: API 1.24.0, `PluginComponentInput.flowShape`.

## Impact

- `src/features/plugins/plugin.types.ts`, `import-graph.ts`; synced plugin types.
- `src/features/diagram/model` (shape list), `store/slices/generated-graph.slice.ts`.
- `src/features/languages/mermaid/` (`parse.ts`, `index.ts`, guide).
- i18n: none new. No persistence schema, history or collaboration change.
