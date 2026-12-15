# Spec Delta

## MODIFIED Requirements

### Requirement: Mermaid is a built-in language with unchanged behaviour

Mermaid SHALL be registered as the built-in language `mermaid`. Its `detect` SHALL accept the
headers `flowchart`, `graph`, `swimlane-beta`, `journey` and `sequenceDiagram`. Its `validate`
SHALL report the errors the flowchart and sequence importers report, with codes and lines. Its
`parse` SHALL turn a `flowchart` into process nodes with their shapes, subgraph panels holding
their members, and labelled connections. It SHALL NOT declare `serialize` yet. Every existing
Mermaid import, export, paste and copy SHALL produce the same result as before.

#### Scenario: A flowchart through the service

- **GIVEN** an empty diagram
- **WHEN** `importText("mermaid", "flowchart LR\n  a([Start]) --> b{Paid?}\n  b -- Yes --> c[(Orders)]")` is called
- **THEN** three process nodes exist with the shapes stadium, diamond and cylinder, two connections
  exist and one is labelled "Yes", and one undo removes them all

## ADDED Requirements

### Requirement: The import vocabulary carries flowchart shapes

The plugin API SHALL be version 1.24.0. A `PluginComponentInput` of type `process-node` SHALL be
created as a process node, with its `flowShape` when it is a known shape and `rectangle`
otherwise. A `flowShape` on any other type SHALL be ignored. The change SHALL be additive.

#### Scenario: Unknown shape

- **WHEN** a plugin imports `{ type: "process-node", flowShape: "blob" }`
- **THEN** a rectangle process node is created
