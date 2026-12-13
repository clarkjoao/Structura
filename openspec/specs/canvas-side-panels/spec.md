# canvas-side-panels Specification

## Purpose

Keeps the canvas wide: one docked side panel at a time, with the assistant chat as the only panel
that may sit beside another.

## Requirements

### Requirement: Docked panels are mutually exclusive

The inspector, the flows panel and plugin document panes SHALL NOT be open together: opening one
SHALL close the others. Opening is any of: the rail button, selecting an element (which unfolds
the inspector), the flows list returning after a recording, and a plugin opening a pane. "Closed"
means the inspector folded to its rail, `showFlows` false, no open pane id. The flows panel takes
the inspector's column without folding it, so opening flows leaves the inspector's fold preference
alone and the inspector returns when flows closes.

#### Scenario: Pane replaces inspector

- **GIVEN** the inspector is open
- **WHEN** the author opens a document pane from the rail
- **THEN** the pane is open and the inspector is folded

#### Scenario: Inspector replaces pane

- **GIVEN** a document pane is open
- **WHEN** the author clicks an element on the canvas
- **THEN** the inspector is unfolded and the pane is closed

#### Scenario: Flows replaces pane

- **GIVEN** a document pane is open
- **WHEN** the author opens the flows panel
- **THEN** flows is open and the pane is closed

#### Scenario: Pane replaces flows

- **GIVEN** the flows panel is open
- **WHEN** a pane is opened
- **THEN** the pane is open and flows is closed

#### Scenario: Recording ends

- **GIVEN** a document pane was opened during a recording
- **WHEN** the recording ends and the flows list returns
- **THEN** the flows list is shown and the pane is closed

#### Scenario: Rail state

- **GIVEN** any of the three is open
- **THEN** exactly one rail button reads as active

### Requirement: The chat is independent

Opening or closing the chat SHALL NOT open or close the inspector, flows or a pane, and opening
any of those SHALL NOT close the chat. The chat MAY be open with exactly one other panel, or alone.

#### Scenario: Chat with a pane

- **GIVEN** a document pane is open
- **WHEN** the author opens the chat
- **THEN** both are open

#### Scenario: Pane opens with chat open

- **GIVEN** the chat and the inspector are open
- **WHEN** a pane is opened
- **THEN** the chat is still open, the pane is open and the inspector is folded

### Requirement: One module owns the rule

`src/components/dockedPanels.ts` SHALL expose `registerDockedPanelCloser(panel, close)` and
`openDockedPanel(panel)` for `"inspector" | "flows" | "document"`; owners register their closer
and call `openDockedPanel` where they open. Closers SHALL NOT call `openDockedPanel` (no
recursion). The module SHALL have no React dependency and SHALL be unit-tested.

#### Scenario: Unit

- **GIVEN** closers registered for all three
- **WHEN** `openDockedPanel("flows")` runs
- **THEN** the inspector and document closers run and the flows closer does not

#### Scenario: Unregister

- **GIVEN** a registered closer that was unregistered
- **WHEN** another panel opens
- **THEN** the removed closer is not called
