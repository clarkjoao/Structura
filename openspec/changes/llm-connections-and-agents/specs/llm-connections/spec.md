# Spec Delta

## ADDED Requirements

### Requirement: Connections are set up from presets

The chat SHALL offer presets for OpenRouter, OpenAI, Anthropic, Ollama, LM Studio and a generic
OpenAI-compatible endpoint. Choosing one SHALL fill the protocol, base URL, auth header and
headers, leaving the user to give a key (none for a local preset) and a model. Everything else
SHALL be under an _Advanced_ section. Stored connections without a preset SHALL keep working
unchanged.

#### Scenario: OpenRouter in three steps

- **WHEN** the user picks OpenRouter, pastes a key and picks a model
- **THEN** the connection can be saved without entering a URL, header or capability

#### Scenario: An old connection

- **GIVEN** a connection saved before presets existed
- **WHEN** the app loads
- **THEN** it behaves exactly as before and opens in the form with its fields intact

### Requirement: Capabilities are read, not ticked

The setup SHALL list the endpoint's models when it can, and SHALL infer for each model whether it
takes tool calls and images from what the service reports or from a curated table. A capability
that is not known SHALL stay unknown, not default to true. The user SHALL be able to override each
capability under _Advanced_.

#### Scenario: A model with tools and images

- **GIVEN** OpenRouter reports `tools` in a model's supported parameters and `image` among its input modalities
- **WHEN** the user selects it
- **THEN** the connection is marked tool-capable and image-capable without any checkbox

#### Scenario: A gateway that reports nothing

- **WHEN** an endpoint returns a model list without capabilities
- **THEN** the capabilities are shown as unknown and the user is offered Test connection

### Requirement: Test connection explains itself

**Test connection** SHALL check that the endpoint answers, that the key is accepted, and that the
chosen model completes one request with a tool, and SHALL record the result as the model's
capabilities. A failure SHALL be classified as `cors`, `auth`, `network` or `http` with a hint on
what to change, and SHALL never print the key.

#### Scenario: A blocked browser call

- **WHEN** the endpoint does not allow the app's origin
- **THEN** the result says it is probably CORS and names the setting to change for that preset

### Requirement: The model list is fetched and optional

The model picker SHALL show the endpoint's models, searchable, with capability badges, and SHALL
fall back to a bundled list and to typing an id when the list cannot be fetched. A failed list
request SHALL NOT prevent saving the connection.

#### Scenario: No list available

- **WHEN** the models request fails
- **THEN** the picker offers the bundled models and a free-text id, and the connection saves

### Requirement: The limited path is visible

When a connection cannot use tools (a proxy connection, or an endpoint whose tool use is false or
unknown), the chat SHALL keep its single-shot behaviour and SHALL tell the user, in the composer,
that only simple edits are available, why, and where to change it.

#### Scenario: A proxy connection

- **GIVEN** a connection in proxy mode
- **WHEN** the chat is open
- **THEN** the composer says simple edits only, with the reason, and sending behaves as before

### Requirement: External agents use the host API

OpenCode and other MCP clients SHALL be documented as clients of the MCP bridge, with a
configuration that matches the server's real command and tool names. No external agent SHALL be
implemented as a `ModelAdapter`.

#### Scenario: The documented config

- **WHEN** the docs' OpenCode snippet is checked against the MCP package
- **THEN** a test fails if its command or tool names no longer exist
