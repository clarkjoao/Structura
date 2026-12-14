# Spec Delta

## ADDED Requirements

### Requirement: Agents render into a diagram kind

`diagrams.render` and `languages.validate` SHALL accept an optional `kind`. Rendering with a kind
SHALL create a diagram of that kind (or use the target diagram's kind) and SHALL add the text
through that kind's text capture as one undo step. It SHALL change nothing on errors, and SHALL
refuse a kind that is not registered or has no text capture.

#### Scenario: A value stream as a guided journey

- **GIVEN** a connected tab
- **WHEN** the agent renders a `swimlane-beta` text with `kind: "guided"` and `newDiagramName: "Checkout — Value stream"`
- **THEN** a guided diagram with that name exists, with its lanes, phases and steps, and it is open

#### Scenario: Errors in a guided text

- **WHEN** the text has an error for the guided kind
- **THEN** the result lists it with its line and no diagram is created

### Requirement: Agents add icons to the library, never replace them

`icons.add` SHALL accept a name and SVG markup of at most 64 KB, SHALL store only the sanitized
markup, SHALL refuse markup that does not survive sanitizing, and SHALL return the existing icon
without changing it when the name is already in the library.

#### Scenario: Script in the SVG

- **WHEN** an agent adds an SVG holding a `<script>` element and an `onload` attribute
- **THEN** the stored icon holds neither

#### Scenario: A name already taken

- **GIVEN** the library holds "core-banking"
- **WHEN** an agent adds another SVG named "Core-Banking"
- **THEN** the result is the existing icon with `created: false` and the library is unchanged

### Requirement: The architect skill draws typed views

The `structura-architect` skill SHALL draw value streams and processes as guided diagrams, SHALL
offer a Context Map (bounded contexts) and a Quanta view, SHALL prefer catalog services for
technologies and assume AWS when the user names no cloud, stating it as an assumption.
