# Proposal

## Why

A survey of the Mermaid documentation (v12, 33 diagram types) found three types besides
`flowchart` and `sequenceDiagram` that describe architecture and map onto Structura's elements:

| Mermaid                                                                        | Structura                                                                                                                                             |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `architecture-beta` — groups, services with icons, junctions, edges with sides | nested panels, catalog services (AWS/GCP/Azure by icon), C4 containers, connections                                                                   |
| `C4Context` / `C4Container` / `C4Component` / `C4Dynamic` / `C4Deployment`     | person, system, container, component, boundaries and deployment nodes as panels, `Rel` as labelled connections with technology; `C4Dynamic` as a flow |
| `erDiagram` — entities with typed attributes and keys, cardinality             | database tables with columns, PK/FK, and labelled relationships                                                                                       |

The rest (mindmap, gantt, pie, kanban, timeline, sankey…) is not architecture and is out of
scope; `classDiagram`, `stateDiagram-v2` and `block` fit partly and are left for later.

## What Changes

- **Plugin API 1.26.0 (additive)**: `PluginComponentInput.columns` for `type: "db-table"` (name,
  data type, primary key, foreign key, unique, nullable); `PluginConnectionInput.technology`.
- **Mermaid `detect`/`validate`/`parse`** for `architecture-beta`, the five C4 headers and
  `erDiagram`, with `MMD_ARCH_*`, `MMD_C4_*` and `MMD_ER_*` problem codes. Each parser places its
  elements on a simple nested grid; the paste and the Import modal lay them out afterwards.
- **Icons and technologies to catalog services**: `logos:aws-lambda`, `logos:google-cloud-run`,
  `logos:azure-functions`… resolve to the registered catalog's service by id or name; Mermaid's
  built-in icons map to fixed elements (`server` → container, `database`/`disk` → a cylinder
  step, `internet`/`cloud` → system).
- The guide documents the three types, what each construct becomes and the limits.

## Non-Goals

- Writing these types back (`serialize` stays the flows' sequence diagrams).
- Edge sides from `architecture-beta` (`L/R/T/B`): Structura's reading direction decides handle
  sides (ADR-0013).
- C4 styling (`UpdateElementStyle`…), sprites, tags and links; ER entity aliases and styling.
- `classDiagram`, `stateDiagram-v2`, `block`.

## Capabilities

### Modified Capabilities

- `language-contributions`: Mermaid reads architecture-beta, C4 and erDiagram.
- `plugin-system`: API 1.26.0.

## Impact

- `plugin.types.ts`, `import-graph.ts`, `generated-graph.slice.ts` (table columns, connection
  technology); synced plugin types.
- `languages/mermaid/` (`header.ts`, `validate.ts`, `parse.ts`, new `architecture.ts`, `c4.ts`,
  `er.ts`, `place.ts`, `catalog.ts`, guide). i18n en + pt-BR for new problem codes.
