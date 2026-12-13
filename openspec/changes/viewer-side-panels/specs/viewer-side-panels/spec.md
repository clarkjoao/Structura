# Spec Delta

## Purpose

Gives the read-only viewer a right-hand panel rail whose inspector shows the same panels as the
editor, without any way to change the diagram.

## ADDED Requirements

### Requirement: The viewer shows a panel rail

When `ViewerCanvas` is given `sidePanels`, it SHALL render the editor's `PanelRail` on its right
edge with an Inspector button. Without the prop (embeds, the scene preview) no rail is rendered.
The shared link and `/viewer` SHALL pass it.

#### Scenario: Rail on a shared link

- **GIVEN** a diagram opened from a share link
- **THEN** the right edge shows the rail with an Inspector button

#### Scenario: No rail in an embed

- **GIVEN** the diagram opened by `EmbedPreview`
- **THEN** no rail is rendered and the canvas keeps its full width

### Requirement: Selecting opens the inspector

Clicking a node SHALL select it and show its panel; clicking a connection SHALL show the
connection's panel; clicking the pane SHALL show the diagram's panel. The Inspector button folds
and unfolds the column. A host-driven `select` and `onElementClick` SHALL behave the same way.

#### Scenario: Node click

- **WHEN** the reader clicks a container
- **THEN** the inspector is open on that container, with its name, description and technology

#### Scenario: Fold

- **GIVEN** the inspector is open
- **WHEN** the reader presses the Inspector button
- **THEN** the column folds and the canvas widens to use the space

### Requirement: The panels are the editor's, read-only

The viewer's inspector SHALL render the editor's panel components, in read-only mode: values appear
as text, an empty value renders nothing, and no control that writes is rendered (delete, duplicate,
group, add, colour, swap direction, handle order, version resolution, plugin inspector slots).

#### Scenario: A value is text

- **GIVEN** a container with technology "Kong"
- **THEN** the panel shows "Kong" as text, with no input

#### Scenario: No write controls

- **GIVEN** any selected element, connection, or the diagram
- **THEN** the panel has no delete, duplicate, group, add or colour control

### Requirement: The panels read the diagram they are shown

Panels SHALL read from the diagram the viewer was handed, not from the reader's workspace store. A
shared diagram that is not in the store SHALL show its own data, and a diagram whose id also exists
in the reader's store SHALL show the shared version.

#### Scenario: Diagram not in the store

- **GIVEN** a share link for a diagram absent from the reader's workspace
- **WHEN** the reader selects a node
- **THEN** its panel shows the shared diagram's data

### Requirement: The viewer never writes

Opening the rail, selecting, navigating and folding SHALL NOT call any store action and SHALL NOT
change the diagram. Read-only panels SHALL receive inert actions.

#### Scenario: Tour of every element

- **WHEN** the reader selects every element, every connection and the diagram in turn
- **THEN** no store action ran and the diagram is unchanged

### Requirement: Navigation inside the inspector works

"Go to" in the Connections tab SHALL select the target in the viewer and bring it into view, and
the "Back to …" button SHALL return to the previous selection.

#### Scenario: Go to a peer

- **GIVEN** node A is selected and its Connections tab lists B
- **WHEN** the reader presses "go to" on B
- **THEN** B is selected and in view, and "Back to A" is offered

### Requirement: The canvas leaves room for the rail

The canvas SHALL keep a definite size and leave the width of the rail and the open inspector free on
the right; fitting the diagram SHALL use the visible width. When the remaining canvas would be
narrower than 320 px, the inspector SHALL open over the canvas instead.

#### Scenario: Fit with the inspector open

- **GIVEN** the inspector is open
- **WHEN** the reader presses fit
- **THEN** the whole diagram is visible beside the inspector
