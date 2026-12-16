# Spec Delta

## ADDED Requirements

### Requirement: The viewer reaches no editor module

The read-only viewer (`ViewerCanvas` and everything it imports) SHALL NOT import, directly or
through a barrel, `features/collaboration`, `infrastructure/persistence`, `features/plugins`,
`features/languages`, a Monaco module or `diagram.store`. A guard test SHALL compute the viewer's
import graph and fail when one of them is reachable.

#### Scenario: A reader module imports the flow barrel

- **GIVEN** a module under the viewer's graph that imports `canvas/flow` (the barrel that exports
  `FlowPanel`)
- **WHEN** the guard runs
- **THEN** it fails and names the import chain to `MermaidImportDialog`

#### Scenario: The graph is clean

- **WHEN** the viewer's graph contains none of the forbidden modules
- **THEN** the guard passes and the checked-in baseline of violations is empty

### Requirement: The viewer needs no router

The viewer SHALL render with no `Router` above it. Navigation out of it SHALL go through one
callback, `onNavigate`, whose default does nothing. The app SHALL supply a value that navigates.

#### Scenario: Mounted bare

- **GIVEN** a diagram with a service badge
- **WHEN** the viewer is mounted with no `Router`
- **THEN** it renders without error, and activating the badge calls `onNavigate` with the service

#### Scenario: Inside the app

- **WHEN** the viewer is mounted by `/viewer` and the service badge is activated
- **THEN** the app navigates as before

### Requirement: The viewer does not touch the editor's state

Mounting a viewer SHALL NOT read, write or hydrate `diagram.store`, and SHALL NOT write the
workspace through `IStoragePort`. The stores a viewer needs SHALL be created per viewer instance.
The editor SHALL keep its singleton stores and hot path unchanged.

#### Scenario: Mounting leaves the editor store empty

- **GIVEN** an empty `diagram.store`
- **WHEN** a viewer is mounted with a diagram
- **THEN** `diagram.store` still holds no diagrams

#### Scenario: Two viewers on one page

- **GIVEN** two viewers with different diagrams
- **WHEN** the reader focuses an element in the first
- **THEN** the second viewer's focus trail, selection and preferences are unchanged

### Requirement: The viewer has its own i18n

The viewer SHALL resolve its strings through an i18n instance of its own, with `en` and `pt-BR`, and
SHALL NOT read or replace the host page's i18n. No viewer string SHALL be hard coded; each SHALL exist
in both locales.

#### Scenario: A host with another language

- **GIVEN** a host whose i18n language is `fr`
- **WHEN** the viewer is mounted with `locale="en"`
- **THEN** the viewer shows English and the host's language is still `fr`

### Requirement: There is one read-only canvas

Exactly one component SHALL mount the read-only canvas, `ViewerCanvas`. A guard test SHALL fail when
another module outside the viewer mounts a read-only canvas.

#### Scenario: A second reading surface

- **WHEN** a module outside the viewer builds its own read-only React Flow canvas
- **THEN** the guard fails and names the module

### Requirement: The embed contract does not change

`embed.html` SHALL answer the `STRUCTURA_*` messages with the same output as before this change, and
the VSCode extension SHALL need no change.

#### Scenario: The extension's message sequence

- **GIVEN** the sequence of messages the VSCode extension sends to the preview
- **WHEN** it is replayed against `EmbedPreview`
- **THEN** the messages posted back to the host are the same as the recorded ones
