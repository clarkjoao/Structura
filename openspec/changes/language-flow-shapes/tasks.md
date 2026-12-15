# Tasks

Read `proposal.md` and `design.md`. Every block ends with `npm run typecheck`, `npm run lint`,
`npm run test` (the touched areas), `npm run cycles:check` and `npm run format:check` green.

## A. Vocabulary

- [x] A.1 Model: `FLOW_NODE_SHAPES` + `isFlowNodeShape` (exhaustive over `FlowNodeShape`)
- [x] A.2 `plugin.types.ts`: `PluginFlowShape`, `PluginComponentInput.flowShape`, API 1.24.0; sync the plugins' types
- [x] A.3 `import-graph.ts` keeps `process-node` and the shape; `GeneratedNodeInput.flowShape` reaches `buildComponentForType`. Verify: import-graph and generated-graph tests

## B. Mermaid parse

- [x] B.1 `languages/mermaid/parse.ts` (design §2) and `parse` on the contribution; the guide's limits updated. Verify: parse test and the `importText` scenario
- [x] B.2 Docs: CHANGELOG, extension-points line, design note in `language-contributions` follow-up list
