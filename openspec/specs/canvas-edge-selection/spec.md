# canvas-edge-selection Specification

## Purpose

Selecting, deleting and editing several connections at once, and selecting everything by scope
(all, only nodes, only edges).

## Requirements

### Requirement: The selection store holds a set of edges

`useCanvasSelectionStore` SHALL hold `selectedEdgeIds: Set<string>` with `selectedEdgeId` as its
primary member. Every writer SHALL keep the invariant
`selectedEdgeId === null || selectedEdgeIds.has(selectedEdgeId)`: setting the primary to a
non-member replaces the set with that one edge; setting the set without the primary demotes the
primary to another member or to null; `clearSelection` empties both.

#### Scenario: Primary promoted

- **GIVEN** `selectedEdgeIds = {e1, e2}` and primary `e1`
- **WHEN** `setSelectedEdgeId("e3")` runs
- **THEN** `selectedEdgeIds = {e3}` and primary `e3`

#### Scenario: Primary dropped

- **GIVEN** `selectedEdgeIds = {e1, e2}` and primary `e1`
- **WHEN** `setSelectedEdgeIds({e2})` runs
- **THEN** primary is `e2`

#### Scenario: Cleared

- **WHEN** `clearSelection()` runs
- **THEN** `selectedEdgeId` is null and `selectedEdgeIds` is empty

### Requirement: Modifier-click toggles edges

Clicking an edge with Shift, Cmd or Ctrl held SHALL toggle that edge in `selectedEdgeIds` and
SHALL NOT change the node selection. A click without a modifier SHALL select only that edge and
clear the node selection, as today. The connection highlight SHALL be the union of the selected
edges and their endpoints.

#### Scenario: Add a second edge

- **GIVEN** edge e1 selected
- **WHEN** the author Shift-clicks e2
- **THEN** both are selected and both are drawn as selected

#### Scenario: Remove with the modifier

- **GIVEN** e1 and e2 selected
- **WHEN** the author Cmd-clicks e1
- **THEN** only e2 is selected

#### Scenario: Plain click replaces

- **GIVEN** e1 and e2 selected
- **WHEN** the author clicks e3 without a modifier
- **THEN** only e3 is selected

#### Scenario: Nodes are left alone

- **GIVEN** node N selected
- **WHEN** the author Shift-clicks edge e1
- **THEN** N and e1 are both selected, and `selectedNodeIds` keeps the same identity

### Requirement: Delete removes every selected edge in one step

Delete/Backspace SHALL remove all selected nodes and all selected edges as one history entry and
then clear both selections.

#### Scenario: Three edges deleted, one undo

- **GIVEN** three edges selected
- **WHEN** the author presses Delete and then Undo
- **THEN** one Delete removed all three, and one Undo restored all three

### Requirement: Select all cycles through scopes

Cmd/Ctrl+A SHALL select, in order of consecutive presses: all (every selectable node and every
visible edge), then only nodes, then only edges, then all again. A press after more than 1500 ms
since the previous one SHALL start again at "all". A scope with nothing to select (a diagram with
no edges) SHALL be skipped. A toast with a stable id SHALL name the scope applied
(`selectAll.scope.all|nodes|edges`). Hidden elements and nodes the canvas does not let the author
select SHALL be excluded.

#### Scenario: First press

- **GIVEN** a diagram with 4 nodes and 3 edges, nothing selected
- **WHEN** the author presses Cmd+A
- **THEN** 4 nodes and 3 edges are selected

#### Scenario: Second press

- **GIVEN** the state above, 600 ms later
- **WHEN** Cmd+A is pressed again
- **THEN** 4 nodes are selected and no edge is

#### Scenario: Third and fourth press

- **GIVEN** the state above, within 1500 ms of each press
- **WHEN** Cmd+A is pressed twice more
- **THEN** only the 3 edges are selected, then everything again

#### Scenario: Window expires

- **GIVEN** the nodes-only scope applied 3 s ago
- **WHEN** Cmd+A is pressed
- **THEN** everything is selected

#### Scenario: No edges

- **GIVEN** a diagram with nodes and no edges
- **WHEN** Cmd+A is pressed twice
- **THEN** the second press selects all again (edges-only is skipped, nodes-only equals all and is skipped too)

### Requirement: Several edges are edited together

With more than one edge selected and no node, the inspector SHALL show a multi-edge panel that
offers the same choices as one connection's panel (interaction, kind, direction, technology) and
applies each to all selected connections through a single `updateConnections(ids, patch)` store
action with one history entry. A choice on which the connections differ SHALL show no pill
selected, and the technology field SHALL say the values are mixed, until the author picks one.
With nodes and edges selected, the multi-select panel SHALL say how many connections are selected
too and its delete action SHALL remove them with the nodes. Waypoint editing and re-routing SHALL
remain single-edge.

#### Scenario: Batch kind

- **GIVEN** edges e1 and e2 selected
- **WHEN** the author picks "Event" in the multi-edge panel
- **THEN** both have `kind` `event` and one Undo restores both

#### Scenario: Mixed values

- **GIVEN** e1 is synchronous and e2 is asynchronous
- **WHEN** the panel is shown
- **THEN** neither interaction pill is selected, and nothing changes until one is picked

### Requirement: Readers of the single edge keep working

Collaboration presence SHALL broadcast the primary edge only. The plugin selection API SHALL
return `connectionId` (the primary, or null) and the new `connectionIds` (all selected, possibly
empty); the plugin API minor version SHALL be bumped and the change recorded in
`docs/architecture/extension-points.md`. Read-only paths (viewer, embed preview) SHALL NOT select
edges.

#### Scenario: Plugin selection

- **GIVEN** e1 and e2 selected
- **WHEN** a plugin calls the selection API
- **THEN** `connectionIds` contains both and `connectionId` is the primary

### Requirement: Strings are localised

All new labels (scope toasts, multi-edge panel, "N connections selected", "mixed") SHALL exist in
`en.json` and `pt-BR.json`.

#### Scenario: Missing key

- **WHEN** the i18n coverage test runs
- **THEN** it passes with the new keys present in both locales
