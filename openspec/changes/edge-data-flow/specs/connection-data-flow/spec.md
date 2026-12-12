# Spec Delta

## Purpose

Lets a connection say which way the data flows without changing which elements it joins, which
handles it uses or how it is laid out.

## ADDED Requirements

### Requirement: A connection's data flow is its own setting

A connection SHALL have a data-flow setting with three values: toward the target (the default,
arrowhead at the target), toward the source (arrowhead at the source) and both (arrowheads at
both). Changing it SHALL change the arrowheads and nothing else of the connection: its source and
target, its handles and sides, its route and bends, its place in the layout and its label SHALL
stay as they were.

#### Scenario: A consumer reads from a broker

- **GIVEN** a connection from a consumer to Kafka, drawn with the arrowhead at Kafka
- **WHEN** the author sets the data flow toward the source
- **THEN** the arrowhead is at the consumer, none at Kafka, and the connection still goes from the
  consumer to Kafka

#### Scenario: The edge does not move

- **WHEN** the flow of any connection changes
- **THEN** its stored source, target, sides and route are identical afterwards

### Requirement: The inspector offers the flow

The connection panel and the multi-connection panel SHALL offer the three flows as "Data flow". A
selection of connections with different flows SHALL show none chosen. The node's Connections tab
SHALL show each connection's flow relative to the node, and SHALL let the author turn a
one-directional arrow around from the row.

#### Scenario: From the node's panel

- **GIVEN** the Kafka node selected, with its Connections tab open and a connection from the
  consumer
- **WHEN** the author presses "Turn the arrow" on that row
- **THEN** the arrowhead moves to the other end and the row's glyph shows the flow leaving Kafka

#### Scenario: Several connections

- **GIVEN** three connections selected, two toward the target and one both ways
- **THEN** the "Data flow" row shows none chosen, and choosing one sets all three

### Requirement: Swapping keeps the arrowheads on the same nodes

Exchanging a connection's source and target SHALL keep each arrowhead on the node it was on: a
connection toward the target becomes one toward the source, and the reverse; a two-way connection
stays two-way; arrowheads set by hand on the connection's style SHALL be exchanged with the ends.
It SHALL remain one undo step. Migrating a legacy reverse connection SHALL be unchanged.

#### Scenario: Swap on a default edge

- **GIVEN** A → B with the arrowhead at B
- **WHEN** the author swaps the ends
- **THEN** the connection goes B → A and the arrowhead is still at B

#### Scenario: Swap on a hand-set arrowhead

- **GIVEN** A → B with `markerStart` set by hand and none at B
- **WHEN** the author swaps the ends
- **THEN** the connection goes B → A and the arrowhead is still at A

### Requirement: A hand-set arrowhead is not silent

When arrowheads set by hand override a connection's data flow, the connection panel SHALL say so
and SHALL offer to clear them, so the flow control always matches what is drawn.

#### Scenario: Flow overridden

- **GIVEN** a connection with `style.markerStart` set
- **THEN** its panel says the arrowheads are set by hand and offers "Reset arrowheads", which
  removes `markerStart` and `markerEnd` from its style

### Requirement: The flow reaches what reads the arrow

The legend and the draw.io export SHALL follow the arrowheads: a backward connection is drawn by
the legend with its arrowhead at the source, in an entry of its own, and exported with it. The
Mermaid export of a flow is a sequence of who calls whom, which is the relation and not the data
flow, so it SHALL NOT change with the flow.

#### Scenario: draw.io

- **GIVEN** a connection from a consumer to Kafka with the flow toward the source
- **WHEN** the diagram is exported to draw.io
- **THEN** the edge has its start arrow and no end arrow

### Requirement: The edge toolbar and the data flow say the same thing

The arrowhead controls of an edge's floating toolbar SHALL show the arrowheads that are drawn,
whether they come from the data flow or from the connection's own style. A pick that makes the
arrowheads one of the three data flows SHALL be stored as that flow, with no arrowhead pinned on
the style; any other pick SHALL be stored on the style.

#### Scenario: The panel moves the toolbar

- **GIVEN** an edge selected, its toolbar showing an arrowhead at the target
- **WHEN** the author sets the data flow toward the source in the panel
- **THEN** the toolbar shows the arrowhead at the source and none at the target

#### Scenario: The toolbar moves the panel

- **GIVEN** an edge with the default flow
- **WHEN** the author gives its start an arrowhead in the toolbar
- **THEN** the panel's data flow reads "both" and the connection carries no pinned arrowhead

#### Scenario: A closed arrow stays closed

- **WHEN** the author picks the filled arrow in the toolbar
- **THEN** the edge is drawn with a filled arrowhead (it was once stored under a spelling the
  canvas drew as an open arrow, and files made then still read as the filled one)

### Requirement: An unknown direction never breaks the canvas

A connection whose direction this build does not recognise SHALL be drawn as one toward the target.

#### Scenario: Value from a newer build

- **GIVEN** a connection with `direction: "something-new"`
- **THEN** it is drawn with the arrowhead at its target and nothing throws
