# Spec Delta

## Purpose

Tells the reader of a diagram what its drawing means, starting with how its systems communicate:
a legend generated from what the diagram actually draws, shown as a node in the editor and as a
collapsible overlay in VIEW, adjustable by the author without being maintained by hand.

## ADDED Requirements

### Requirement: Communication entries are the edge signatures in use

The legend SHALL have one communication entry per distinct signature among the connections shown,
where a signature is the drawn colour (or the default), stroke style, stroke width, animation, and
start and end markers, as the canvas draws them. Connections that draw identically SHALL share one
entry; transient overlays (selection, flow playback, version ghosts, compare, tag dimming) SHALL
NOT create or split entries.

#### Scenario: Two styles in use

- **GIVEN** a diagram with three solid default-colour connections and two dashed ones
- **WHEN** its legend is built
- **THEN** it has exactly two communication entries, one solid and one dashed

#### Scenario: Colour splits an entry

- **GIVEN** two solid connections, one with `style.color` `#22c55e` and one without colour
- **WHEN** its legend is built
- **THEN** it has two communication entries, each sampled with its own colour

#### Scenario: Hidden connections do not count

- **GIVEN** a connection that is not shown in the current view
- **WHEN** the legend is built
- **THEN** its signature appears only if a shown connection also draws with it

#### Scenario: Pod links as drawn

- **GIVEN** a connection inside a Kubernetes pod, drawn dashed with the pod-link colour although it stores no style
- **WHEN** the legend is built
- **THEN** its entry has the dashed pod-link signature, not the default one

### Requirement: Entry sample matches the drawing

Each communication entry SHALL show a sample line drawn with the signature's colour, stroke style,
width, animation and end markers, so a reader can match it to the canvas by sight.

#### Scenario: Bidirectional sample

- **GIVEN** an entry whose signature has arrow markers at both ends
- **WHEN** the legend is shown
- **THEN** the entry's sample line shows an arrowhead at both ends

### Requirement: Entry name is generated from kind and technology

An entry's generated name SHALL be the distinct connection `kind`s (up to two, then "+N") followed
by " · " and the distinct technologies (up to two, then "+N") of the connections drawn with it.
Technologies SHALL be compared trimmed and case-insensitively, shown with the first spelling met.
A connection's `label` SHALL NOT be part of the name.

#### Scenario: Kind and technology

- **GIVEN** an entry whose connections are all `kind: "event"` with technology "Kafka"
- **WHEN** the legend is shown
- **THEN** the entry is named "event · Kafka" (with `kind` resolved through i18n)

#### Scenario: Many technologies

- **GIVEN** an entry whose connections use technologies "HTTP", "gRPC" and "GraphQL"
- **WHEN** the legend is shown
- **THEN** the name lists two technologies followed by "+1"

#### Scenario: Case-insensitive technology

- **GIVEN** connections with technologies "HTTP" and " http "
- **WHEN** the legend is shown
- **THEN** the technology appears once, as "HTTP"

#### Scenario: Neither kind nor technology

- **GIVEN** an entry whose connections have no `kind` and no `technology`
- **WHEN** the legend is shown
- **THEN** the entry is named by its interaction ("Synchronous" or "Asynchronous")

### Requirement: Entries are ordered by use

Communication entries SHALL be ordered by the number of shown connections drawn with them,
descending, and then by signature, so the same diagram always lists them in the same order.

#### Scenario: Most used first

- **GIVEN** one signature used by five connections and another by two
- **WHEN** the legend is shown
- **THEN** the five-connection entry is listed first

### Requirement: Boundary and domain sections are kept

The legend SHALL keep its boundary-type and domain sections, built as today from what is shown,
and SHALL replace its interaction (sync/async) section with the communication entries.

#### Scenario: Network boundary in use

- **GIVEN** a diagram with a Network boundary and two connection signatures
- **WHEN** the legend is shown
- **THEN** it lists the Network boundary type and two communication entries, and no separate sync/async section

### Requirement: Author can rename an entry

The author SHALL be able to give an entry a name from the diagram panel. That name SHALL replace
the generated one wherever the legend is shown; clearing it SHALL restore the generated name.

#### Scenario: Rename

- **GIVEN** an entry generated as "event · Kafka"
- **WHEN** the author renames it "Domain events"
- **THEN** the overlay and the editor node both show "Domain events"

#### Scenario: Clear the name

- **GIVEN** a renamed entry
- **WHEN** the author clears its name
- **THEN** the generated name is shown again

### Requirement: Author can hide an entry

The author SHALL be able to hide an entry from the diagram panel. A hidden entry SHALL NOT be shown
in the overlay or the editor node, SHALL still be listed (marked hidden) in the diagram panel, and
SHALL NOT count toward the automatic display threshold.

#### Scenario: Hide

- **GIVEN** a diagram with three entries
- **WHEN** the author hides one
- **THEN** the overlay lists two entries and the diagram panel still lists three, one marked hidden

### Requirement: Overrides follow the signature

Renames and hides SHALL be stored on the diagram keyed by signature. An override whose signature is
no longer in use SHALL be kept and SHALL apply again when that signature is drawn again.

#### Scenario: Colour change and undo

- **GIVEN** an entry renamed "Domain events" for a dashed orange signature
- **WHEN** the author recolours those connections, then undoes the recolour
- **THEN** after the recolour the new signature shows its generated name, and after the undo the entry is named "Domain events" again

### Requirement: Legend display has three states

A diagram's `showLegend` SHALL be one of: absent (automatic), `true` (always), `false` (never). The
diagram panel SHALL offer the three. Automatic SHALL show the VIEW overlay when there are two or
more visible communication entries; the editor canvas node SHALL appear only when `showLegend` is
`true`.

#### Scenario: Automatic with two signatures

- **GIVEN** a diagram with no `showLegend` and two visible communication entries
- **WHEN** it is opened in VIEW
- **THEN** the legend overlay is shown, and in the editor no legend node is drawn

#### Scenario: Automatic with one signature

- **GIVEN** a diagram with no `showLegend` and one communication entry
- **WHEN** it is opened in VIEW
- **THEN** no legend overlay is shown

#### Scenario: Never

- **GIVEN** a diagram with `showLegend: false` and four entries
- **WHEN** it is opened in VIEW
- **THEN** no legend overlay is shown, and the reader is offered no way to open one

#### Scenario: Always

- **GIVEN** a diagram with `showLegend: true` and one entry
- **WHEN** it is opened in VIEW and in the editor
- **THEN** VIEW shows the overlay and the editor draws the legend node

#### Scenario: Existing diagrams in the editor

- **GIVEN** a diagram saved before this change without `showLegend`
- **WHEN** it is opened in the editor
- **THEN** it is drawn exactly as before, with no legend node

### Requirement: VIEW shows the legend as an overlay, not a node

In VIEW (shared link and embed) the legend SHALL be an overlay anchored to the viewport, readable at
any zoom, and the legend node SHALL NOT be drawn on the canvas. The overlay SHALL NOT cover the
reading rail, the flow invite, or the canvas controls.

#### Scenario: Zoom does not move the overlay

- **GIVEN** a shared diagram showing the legend overlay
- **WHEN** the reader zooms and pans
- **THEN** the overlay keeps its size and position, and no legend node appears on the canvas

#### Scenario: Reading a script

- **GIVEN** a shared diagram with the legend overlay open
- **WHEN** the reader starts a script and the reading rail opens
- **THEN** the overlay does not overlap the rail

### Requirement: Reader can collapse the overlay

The reader SHALL be able to collapse the overlay to a single button and expand it again. The choice
SHALL be remembered in the reader's browser only, never written to the diagram, and SHALL survive
a reload of the same surface.

#### Scenario: Collapse persists

- **GIVEN** a reader who collapsed the overlay on a shared link
- **WHEN** they reload the page
- **THEN** the overlay is still collapsed and the diagram is unchanged

#### Scenario: Storage unavailable

- **GIVEN** a browser where local storage throws
- **WHEN** the overlay is shown
- **THEN** it uses the surface's default state and collapsing still works for the session

### Requirement: Default overlay state depends on the surface

The overlay SHALL start expanded on a shared link and collapsed in the embed, unless the reader has
a remembered choice.

#### Scenario: Embed default

- **GIVEN** a diagram with two entries opened in the embed for the first time
- **WHEN** it renders
- **THEN** the legend shows as a collapsed button

### Requirement: Embed host can set the overlay state

The embed protocol SHALL accept a `STRUCTURA_LEGEND` message with `mode` `open`, `collapsed` or
`off`. `open` and `collapsed` SHALL set the overlay state; `off` SHALL remove the overlay. A
malformed message SHALL be ignored. A diagram's `showLegend: false` SHALL win over `open`.

#### Scenario: Host turns it off

- **GIVEN** an embed showing the legend button
- **WHEN** the host posts `{ type: "STRUCTURA_LEGEND", mode: "off" }`
- **THEN** no legend overlay or button is shown

#### Scenario: Malformed message

- **WHEN** the host posts `{ type: "STRUCTURA_LEGEND", mode: "maybe" }`
- **THEN** the legend state does not change

### Requirement: Hovering an entry highlights its edges

In VIEW, hovering or focusing a communication entry SHALL highlight every edge drawn with that
signature and dim every other edge; leaving SHALL restore them. Clicking an entry SHALL pin the
highlight; clicking it again or pressing Esc SHALL clear it. The highlight SHALL NOT change the
diagram, the selection, or the viewport.

#### Scenario: Hover

- **GIVEN** a shared diagram with entries "event · Kafka" and "call · HTTP"
- **WHEN** the reader hovers "event · Kafka"
- **THEN** the Kafka edges are highlighted and the HTTP edges are dimmed, and moving away restores both

#### Scenario: Pin and clear

- **GIVEN** the reader clicked "event · Kafka"
- **WHEN** they press Esc
- **THEN** no edge is highlighted or dimmed

#### Scenario: Keyboard

- **GIVEN** the overlay is expanded
- **WHEN** the reader tabs to an entry
- **THEN** its edges are highlighted as on hover

### Requirement: Highlight yields to a script reading

While a script is being read in VIEW, legend entries SHALL NOT highlight or dim edges, and any
pinned highlight SHALL be cleared, so the reading's own emphasis is the only one on the canvas.

#### Scenario: Pinned highlight then reading

- **GIVEN** a pinned legend highlight
- **WHEN** the reader starts a script
- **THEN** the legend highlight is cleared and hovering an entry dims nothing

### Requirement: Colour the remaining technologies automatically

The diagram panel SHALL offer an action that gives every connection with a technology and no
`style.color` the colour assigned to its technology (trimmed, case-insensitive) from a fixed
eight-colour palette readable in light and dark themes, skipping palette colours other connections
already use while any remain. Connections with a colour or no technology SHALL be left unchanged.

#### Scenario: Two technologies

- **GIVEN** uncoloured connections with technologies "Kafka", "kafka" and "HTTP", and one already red
- **WHEN** the author applies "Colour by technology" and confirms
- **THEN** both Kafka connections get one colour, HTTP gets another, and the red one is unchanged

#### Scenario: Nothing to colour

- **GIVEN** a diagram where every connection with a technology already has a colour
- **WHEN** the diagram panel is shown
- **THEN** the action is disabled and says there is nothing to colour

### Requirement: Author chooses each technology's colour

The diagram panel SHALL list every technology the diagram's connections use (trimmed,
case-insensitive), each with its current colour: one shared colour, none, or mixed. The author SHALL
be able to give a technology a palette colour or any colour, which colours all its connections, or
choose no colour, which removes their colour and keeps the rest of their style. Each choice SHALL be
one history entry through `pushHistory`; a free colour SHALL be written once, when the picker
closes.

#### Scenario: Pick a palette colour

- **GIVEN** connections with technologies "Kafka" and "kafka", one already red
- **WHEN** the author gives Kafka the palette's violet
- **THEN** both connections are violet and the row shows one colour

#### Scenario: No colour

- **GIVEN** Kafka connections coloured orange, one with a custom stroke width
- **WHEN** the author chooses "No colour" for Kafka
- **THEN** both connections lose their colour, the stroke width is kept, and the legend shows the default stroke

#### Scenario: Free colour is one step

- **GIVEN** the author opens HTTP's free colour picker and drags through several colours
- **WHEN** the picker closes on `#123456`
- **THEN** HTTP's connections are `#123456` and a single undo restores them

#### Scenario: Mixed

- **GIVEN** gRPC connections, one blue and one uncoloured
- **WHEN** the panel is shown
- **THEN** the gRPC row reads mixed

### Requirement: Colouring is confirmed and undoable

Before colouring, the panel SHALL show how many connections will change and ask to confirm. Applying
SHALL record one history entry through `pushHistory`, so a single undo restores every connection.
With more technologies than unused palette colours, the panel SHALL warn that colours repeat.

#### Scenario: One undo

- **GIVEN** the author coloured twelve connections
- **WHEN** they undo once
- **THEN** all twelve are back to no colour

#### Scenario: Colours already in use

- **GIVEN** HTTP connections already drawn in the palette's first colour and an uncoloured gRPC connection
- **WHEN** the author applies "Colour by technology"
- **THEN** gRPC gets a palette colour no connection uses

#### Scenario: Palette exhausted

- **GIVEN** ten distinct uncoloured technologies
- **WHEN** the author opens the action
- **THEN** the confirmation warns that colours repeat

### Requirement: Legend settings persist and travel

`showLegend` and the entry overrides SHALL be saved through the storage port, SHALL survive a
save and reopen, SHALL travel in a shared link, and SHALL trigger a folder-sync write when changed.
Changing them SHALL NOT alter the diagram's snapshot.

#### Scenario: Round trip

- **GIVEN** a diagram with `showLegend: false` and one renamed entry
- **WHEN** it is saved, closed and reopened, and also opened from a share link
- **THEN** both keep `showLegend: false` and the renamed entry

### Requirement: Legend text is translated

Every string the legend, the overlay, the diagram panel controls and the colour action introduce
SHALL be resolved through the translation layer and present in `en` and `pt-BR`. Author-given entry
names and technologies SHALL be shown as typed.

#### Scenario: Portuguese reader

- **GIVEN** the interface in pt-BR
- **WHEN** an unnamed asynchronous entry with no kind and no technology is shown
- **THEN** it is named "Assíncrona" and the collapse button is labelled in Portuguese
