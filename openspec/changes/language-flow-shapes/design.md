# Design

## 1. Vocabulary

`plugin.types.ts`: `export type PluginFlowShape = "rectangle" | … | "evidence"` (the
`FlowNodeShape` values, written out: plugins receive this file verbatim and cannot import the
model), and `PluginComponentInput.flowShape?: PluginFlowShape`. API 1.24.0.

`import-graph.ts`:

- `importedType` keeps `process-node` (through `isProcessNodeType`, so a legacy alias maps to
  the current type).
- `validComponents` keeps `flowShape` only when `isFlowNodeShape` accepts it; a process node
  without a valid shape gets `rectangle`; any other type drops the field.

`GeneratedNodeInput.flowShape?: FlowNodeShape`, passed to `buildComponentForType`'s existing
`flowShape` parameter. Nothing else in the store changes.

The model gets `FLOW_NODE_SHAPES` as the keys of a `Record<FlowNodeShape, true>` (so adding a
shape to the union without the list fails to compile) and `isFlowNodeShape`.

## 2. Mermaid `parse`

`languages/mermaid/parse.ts`: for a `flowchart` text, run `parseMermaidFlowchart(text, {}, {},
ctx.anchor)` and map the plan:

| plan             | importer input                                                                       |
| ---------------- | ------------------------------------------------------------------------------------ |
| process node     | `{ key: id, name, type: "process-node", flowShape, parentKey, x, y, width, height }` |
| panel (subgraph) | `{ key: id, name, type: "panel", parentKey, x, y, width, height }`                   |
| connection       | `{ source, target, label }`                                                          |
| warnings         | their i18n text is not available to a plain result: English sentences, as plugins do |

Layouts are already relative to the parent panel in the plan, which is what `parentKey` expects.
Matching to existing elements by name is not done (the plan is built against an empty diagram);
`importText` adds a new graph each time.

Any other header returns an empty result with one warning; `validate` already says
`MMD_NOT_A_GRAPH` / the sequence path, and `importText` stops on errors before `parse` runs.

## 3. Tests

- `import-graph` keeps a process node and its shape, maps an unknown shape to `rectangle`, drops
  `flowShape` on a container.
- `generated-graph.slice`: a generated process node is created with its shape.
- Mermaid: `parse` of a flowchart with a decision, a cylinder and a subgraph yields the shapes,
  the panel parent and the edges; `importText("mermaid", …)` adds them as one undo step.
