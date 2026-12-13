# canvas-duplicate-placement Specification

## Purpose

Where the copy of a duplicated panel/group lands: next to the original, never on top of it.

## Requirements

### Requirement: A duplicated panel is placed outside the original

When a duplicated selection contains a panel/group, the copy SHALL be placed so its bounding box
does not overlap the bounding box of the selected top-level nodes: to the right of it when the
diagram direction is `LR` or absent, below it when `TB`, separated by 40 canvas units. If that
spot overlaps any other top-level node, the copy SHALL advance along the same axis by its own size
plus the gap until a free spot is found, up to 50 steps, then use the last candidate. Touching
edges do not count as overlap. Children of a duplicated panel SHALL move with it, keeping their
relative offsets and parent.

#### Scenario: Left-to-right

- **GIVEN** a diagram with direction `LR` and a panel at (100, 100) sized 400×300 with two children
- **WHEN** the author duplicates the panel (Cmd+D)
- **THEN** the copy's top-left is at (540, 100) and its children keep their offsets inside it

#### Scenario: Top-to-bottom

- **GIVEN** a diagram with direction `TB` and the same panel
- **WHEN** the author duplicates it
- **THEN** the copy's top-left is at (100, 440)

#### Scenario: Spot taken

- **GIVEN** `LR` and another top-level node occupying (540, 100) to (700, 200)
- **WHEN** the panel is duplicated
- **THEN** the copy is advanced right until it overlaps no top-level node

#### Scenario: Context menu and multi-select panel agree

- **WHEN** a panel is duplicated from the context menu, from the multi-select panel, or with Cmd+D
- **THEN** all three place the copy at the same position

#### Scenario: Panel and node together

- **GIVEN** a panel and a loose node selected together
- **WHEN** duplicated
- **THEN** the union of their bounds is the original's bounding box, and the copy keeps the same relative arrangement outside it

### Requirement: Other duplicates are unchanged

Duplicating a selection with no panel SHALL keep the current placement (selection centre offset
by 20 units), and Cmd+V SHALL keep pasting at the pointer. A child duplicated alone keeps its
parent as it does today.

#### Scenario: Plain node

- **GIVEN** one loose node selected
- **WHEN** duplicated
- **THEN** the copy is offset by 20 units as before

### Requirement: The rule lives in one place

`planDuplicatePosition` SHALL be a pure function in `utils/duplicatePlacement.ts` called only from
`duplicateSelection`; the call sites of `duplicateSelection` SHALL NOT compute positions. It
SHALL be unit-tested for both directions, collisions, the step cap and touching edges.

#### Scenario: Guard

- **WHEN** the unit tests run
- **THEN** each scenario above is covered by a test on `planDuplicatePosition` or `duplicateSelection`
