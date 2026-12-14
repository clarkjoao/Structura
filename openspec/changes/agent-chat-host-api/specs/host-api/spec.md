# Spec Delta

## ADDED Requirements

### Requirement: One host API serves every channel

Structura SHALL define one typed request/response contract (the host API: languages, diagrams,
icons) with its own semver version, and every channel that lets something other than the canvas
change or read a diagram (the agent WebSocket, the in-app chat, the embed editor) SHALL serve it
through the same handlers. A transport SHALL carry only `request(method, params)` and its result or
error.

#### Scenario: Same answer on two transports

- **GIVEN** a diagram open in the tab
- **WHEN** the same `diagrams.get` is asked through the direct transport and through the WebSocket
- **THEN** both return the same result

#### Scenario: A newer major

- **WHEN** a peer announces a host API major the tab does not know
- **THEN** the tab refuses the session and says so

### Requirement: Sessions have scopes

A session SHALL carry scopes from `read`, `draw`, `icons` and `screenshot`. A call outside them
SHALL fail with `forbidden` before any handler runs. A WebSocket pairing SHALL grant all four. An
embed host SHALL be granted the scopes its origin is listed with, and a bare origin SHALL mean
`read`. No scope SHALL allow deleting or editing existing elements.

#### Scenario: A read-only host

- **GIVEN** an embed host whose origin has only `read`
- **WHEN** it calls `diagrams.render`
- **THEN** the answer is `forbidden` and the diagram is unchanged

#### Scenario: An origin that is not listed

- **WHEN** a page whose origin is not allowed posts a host call
- **THEN** it gets no answer

### Requirement: What is drawn can be reviewed

`diagrams.render` SHALL accept `review: "propose" | "apply"`. When the effective mode is
`propose`, the added elements SHALL be marked and offered with Keep and Discard, and Discard SHALL
remove exactly what that render added (elements, connections and recorded flows), as one undo step,
leaving what the user drew since. The effective mode SHALL be `propose` whenever the
user's setting requires review, whatever the caller asked. The result SHALL name the proposal.

#### Scenario: The user requires review

- **GIVEN** the setting "review what agents draw" is on
- **WHEN** an agent renders with `review: "apply"`
- **THEN** the elements appear marked with Keep / Discard and the result carries a proposal

#### Scenario: Discard

- **WHEN** the user discards the proposal
- **THEN** the diagram holds none of what the render added, and one undo brings it all back

### Requirement: The MCP server is unchanged for its users

`structura-mcp` SHALL keep its tools, their inputs and results, and the pairing flow.

#### Scenario: Existing agent

- **GIVEN** an agent written against ADR-0016's tools
- **WHEN** it renders a C4 text with `newDiagramName`
- **THEN** the diagram appears applied, as one undo step, unless the user requires review
