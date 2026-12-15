# Spec Delta

## MODIFIED Requirements

### Requirement: The chat is an agent over the host API

The chat SHALL run the agent loop when the connection's model is known to take tool calls, as
established by the connection's inferred or overridden capabilities, or by the first-party
Anthropic and OpenAI presets. The adapter SHALL be chosen by the connection's protocol:
Anthropic Messages, OpenAI Responses (the OpenAI preset, when enabled) or chat.completions
(every other compatible endpoint). A connection whose tool use is false or unknown SHALL use the
single-shot path.

#### Scenario: OpenRouter with a tool-capable model

- **GIVEN** an OpenRouter connection whose model reports tool support
- **WHEN** the user asks for a view
- **THEN** the turn is an agent loop through the chat.completions adapter

#### Scenario: Tool use unknown

- **GIVEN** a custom endpoint whose capabilities were never read
- **WHEN** the user sends a message
- **THEN** the single-shot path is used and the composer says why

## ADDED Requirements

### Requirement: A missing tool call is reported as a capability problem

When an agent turn's first model reply contains text where a tool call was expected and the
model's tool use was only inferred, the chat SHALL tell the user the model may not support tools
and offer to mark it as such, instead of ending with an empty or confusing reply.

#### Scenario: A model that ignores tools

- **GIVEN** a model inferred as tool-capable that answers in prose and never calls a tool
- **WHEN** the turn ends
- **THEN** the chat suggests testing or overriding the connection's capabilities
