# Spec Delta

## ADDED Requirements

### Requirement: Plugins read and import flows (API 1.25.0)

`DiagramSnapshot.flows` SHALL list every flow with its steps in reading order, and connection
snapshots SHALL carry `interaction` and `kind`. An `ImportResult` MAY carry flows whose steps name
component and connection keys of the same result or existing ids; the import SHALL remain one undo
step, and a reference that does not resolve SHALL be dropped from its step.

#### Scenario: A flow round trip

- **GIVEN** a diagram with a recorded flow of two steps
- **WHEN** a plugin reads the diagram
- **THEN** the flow is listed with both steps, their connections and their order

### Requirement: Mermaid serializes flows and parses sequence diagrams

The Mermaid language SHALL `serialize` a diagram as the same text the Mermaid export writes, and
SHALL `parse` a `sequenceDiagram` into participants, connections and one flow.

#### Scenario: Same export

- **GIVEN** a diagram with two flows
- **WHEN** it is serialized through the Mermaid language
- **THEN** the text equals `exportMermaid` for the same diagram

### Requirement: Mermaid can be pasted and imported from the Import modal

Pasting text that a language with `parse` recognises on the canvas SHALL import it into the open
diagram as one undo step, unless the diagram's kind takes the paste. The Import modal SHALL offer
Mermaid as a format, by text or file; on the dashboard it SHALL create a diagram for it. Every
string SHALL be in en and pt-BR.

#### Scenario: Paste a flowchart on a freehand diagram

- **WHEN** the author pastes `flowchart LR\n  a --> b` on a freehand diagram
- **THEN** two process nodes and a connection are added and selected, and one undo removes them
