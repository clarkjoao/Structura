# Proposal

## Why

The chat is now an agent over the host API (ADR-0018), but getting a model into it is still a
form for people who know wire protocols: a provider enum, a mode, an auth header, and two
capability boxes the user must tick by hand. An audit of `sendMessage` shows that only two things
still fall to the legacy JSON-envelope path: a connection in `proxy` mode, and a `custom` one
that did not tick `toolUse` (or has no base URL). Anthropic and OpenAI direct are already agents.
OpenRouter, a local Ollama or LM Studio, and every OpenAI-compatible gateway are reachable only as
"custom", so they land on the weaker path by default. The model presets are a short hard-coded
list that predates the current model families.

The user also wants other agents (OpenCode and similar) to work with Structura. ADR-0019 records
the direction: connections are presets over three wire protocols, capabilities are read from the
service, and external agents are clients of the host API, not models.

## What Changes

- **Connection presets.** Data-driven descriptors (OpenRouter, OpenAI, Anthropic, Ollama,
  LM Studio, other OpenAI-compatible) replace the provider/mode/auth fields in the common case.
  Stored connections keep working; a connection gains an optional `preset` id.
- **Guided setup.** Pick a preset, paste a key, pick a model. Base URL, headers and capability
  overrides move under _Advanced_. A **Test connection** action says what worked, what the model
  can do, and what to change on a CORS or auth failure.
- **Read capabilities.** Tool use and image input are inferred from the endpoint's model list
  (OpenRouter `supported_parameters` / `architecture.input_modalities`, Ollama per-model
  capabilities, a curated table for Anthropic and OpenAI). The checkboxes become overrides.
- **Fetched model lists.** The model picker lists the endpoint's models (searchable, capability
  badges). The bundled presets shrink to an offline fallback and are refreshed to the Claude 5
  family and current OpenAI models.
- **OpenAI Responses adapter** for the OpenAI preset behind the existing `ModelAdapter`;
  chat.completions stays for every other compatible endpoint.
- **Envelope path named and bounded.** It stays only for connections without tool use, shown in
  the UI as limited, with a pointer to what would enable the agent. The team proxy's tool-use
  contract (v2) is written down so it can be retired later.
- **External agents.** A tested, documented OpenCode setup against the MCP bridge (and the same
  recipe for other MCP clients). A time-boxed spike on driving OpenCode (`opencode serve`) from
  the chat, with a go/no-go recorded in the design.

## Non-Goals

- Retiring the envelope path or changing the team proxy server (this repo has no server for it).
- Moving keys out of the browser; a server-side key vault.
- Running OpenCode (or any agent) as a `ModelAdapter`; ACP, Channels and AG-UI as general
  transports (ADR-0018 left them for their own decisions).
- New diagram languages, kinds, or host API methods.

## Capabilities

### New Capabilities

- `llm-connections`: presets, guided setup, test connection, inferred capabilities, fetched model
  lists, and what the chat does for a connection that cannot do tool use.

### Modified Capabilities

- `agent-chat`: the adapter selection reads the connection's inferred capabilities; a Responses
  adapter joins the Anthropic and chat.completions ones.

## Impact

- `src/features/llm/` (`types.ts`, `llm-storage.ts`, `model-presets.ts`, new `connections/`
  presets, capability inference and model listing, `providers/*`, `agent/model-adapter.ts`, a new
  Responses adapter, `components/LLMSettings.tsx`, `LLMSelector.tsx`).
- i18n en and pt-BR, `docs/guides/ai-agents.md` (OpenCode and OpenRouter recipes, CORS notes),
  `docs/guides/llm-providers.md` if present, CHANGELOG, ADR-0019.
- Stored connections: additive optional fields only, so no migration and no IndexedDB bump.
