# Spec Delta

## ADDED Requirements

### Requirement: The bridge is local and opened by the user

The MCP server SHALL listen on the loopback interface only and SHALL accept a tab only with the
pairing token of its run. The app SHALL connect only when opened with `?agent=<port>.<token>`,
only to `127.0.0.1`, SHALL remove the parameter from the address bar, SHALL show while connected a
chip that disconnects, and SHALL persist nothing about the bridge.

#### Scenario: Wrong token

- **WHEN** a client sends a hello with another token
- **THEN** the server closes the connection with code 4001 and keeps no tab

### Requirement: Agents draw and read through the language service

The bridge SHALL offer listing languages, reading a guide, validating, listing and reading
diagrams, rendering text into a new or existing diagram, exporting a diagram in a language, and a
PNG of a diagram. Rendering SHALL validate first, change nothing on errors, add what it draws as one
undo step and lay it out. The bridge SHALL NOT delete or modify existing elements.

#### Scenario: Render into a new diagram

- **GIVEN** a connected tab
- **WHEN** the agent renders a Mermaid C4 text with `newDiagramName: "Orders"`
- **THEN** a diagram "Orders" exists with the elements, it is open, and the result lists what was added

#### Scenario: No tab

- **WHEN** any tool runs and no tab is connected
- **THEN** it answers with the link to open and changes nothing

### Requirement: One protocol

The protocol file in `mcp/` SHALL be identical to the app's, and a test SHALL fail when they differ.
Every string the tab shows SHALL be in en and pt-BR.
