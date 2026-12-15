# Tasks

## A. Plugin API 1.25.0

- [x] A.1 `plugin.types.ts`: flow snapshot and input types, connection semantics, version; sync plugins
- [x] A.2 `snapshots.ts`: flows (reading order) and connection semantics. Verify: snapshots test
- [x] A.3 `import-graph.ts` + `generated-graph.slice.ts` + `run-plugin-import.ts`: keyed edges with semantics, flows in the same checkpoint. Verify: import-graph, slice and run-plugin-import tests

## B. Mermaid

- [x] B.1 `stepsToMermaid` narrower parameters; `serialize` pinned against `exportMermaid`
- [x] B.2 `parse` of `sequenceDiagram` with one flow

## C. Entry points

- [x] C.1 Canvas paste through `detectLanguage` + `importText`, after the guided kind
- [x] C.2 Import modal: Mermaid format (text or file), editor and dashboard

## D. Docs and checks

- [x] D.1 Guide, CHANGELOG, extension-points; full gates
