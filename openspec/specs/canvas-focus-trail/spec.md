# canvas-focus-trail Specification

## Purpose

Lets the author go back to where they were after chaining "go to" jumps from one element to
another through the inspector.

## Requirements

### Requirement: Navigating to a related element remembers where it came from

When the author navigates to another element with a "go to" action (the Connections tab's peer
button, the references list, the ref → original button), the editor SHALL push the previous
selection and viewport on a focus trail before moving. The trail SHALL hold at most 20 entries
(the oldest is dropped). Selecting through search SHALL NOT push.

#### Scenario: Go to a peer

- **GIVEN** node A selected and the Connections tab open, with peer B
- **WHEN** the author presses "go to B"
- **THEN** B is the selection and the viewport frames B
- **AND** the trail has one entry for A

#### Scenario: Search does not push

- **GIVEN** node A selected
- **WHEN** the author picks node B from the search results
- **THEN** B is selected and the trail is empty

#### Scenario: Nothing selected, nothing to remember

- **GIVEN** no selection
- **WHEN** a "go to" action targets B
- **THEN** B is selected and the trail stays empty

### Requirement: Going back restores selection and viewport

The inspector SHALL show a "Back to {name}" button while the trail is not empty, naming the
element of the top entry, and the `Alt+ArrowLeft` shortcut SHALL do the same action (ignored while
a text field has focus). Going back SHALL pop the top entry, restore its selection through the
selection store setters, and restore its viewport with the canvas's animation duration. Ids that no
longer exist SHALL be skipped; an entry with no surviving ids is discarded and the next one is used.

#### Scenario: Back after one jump

- **GIVEN** the trail has one entry for A, and B is selected
- **WHEN** the author presses "Back to A"
- **THEN** A is the selection, the viewport is the one saved with A, and the trail is empty
- **AND** the button is no longer shown

#### Scenario: Chained jumps unwind in order

- **GIVEN** the author went A → B → C
- **WHEN** they go back twice
- **THEN** the selection is B, then A

#### Scenario: A deleted element is skipped

- **GIVEN** the trail has entries for A (top) and Z, and A was deleted
- **WHEN** the author goes back
- **THEN** Z is selected

#### Scenario: Shortcut while typing

- **GIVEN** the trail is not empty and a text field has focus
- **WHEN** `Alt+ArrowLeft` is pressed
- **THEN** the trail is unchanged

### Requirement: A new intention clears the trail

The trail SHALL be cleared when the author clicks a node, an edge or the empty canvas, makes a box
selection, double-clicks a node, picks a search result, presses Esc to clear the selection, or
changes diagram. The trail SHALL NOT be persisted and SHALL NOT enter undo history.

#### Scenario: Click on the canvas

- **GIVEN** a trail with two entries
- **WHEN** the author clicks any node
- **THEN** the trail is empty and the "Back" button is hidden

#### Scenario: Diagram change

- **GIVEN** a trail with one entry
- **WHEN** the active diagram changes
- **THEN** the trail is empty

### Requirement: Strings and shortcut are localised

`focusTrail.back` and `shortcutsModal.focusBack` SHALL exist in both `en.json` and `pt-BR.json`,
and the shortcut SHALL be listed in the shortcuts modal.

#### Scenario: Portuguese label

- **GIVEN** the language is pt-BR
- **WHEN** the button is shown for element "API"
- **THEN** it reads "Voltar para API"
