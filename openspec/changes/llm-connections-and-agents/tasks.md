# Tasks

## A. Presets and capabilities

- [x] A.1 `connections/presets.ts`: the six presets as data; `preset?` on `LLMConnection`/`LLMConfig`; `protocol` derived from `provider`. Verify: unit tests, stored connections without `preset` load unchanged
- [x] A.2 `connections/models.ts`: list models per preset (OpenRouter, Ollama, OpenAI, Anthropic, generic `/models`), cached in `kvStorage` with a TTL; failures typed. Verify: tests with recorded responses for each shape
- [x] A.3 `connections/capabilities.ts`: tri-state inference (OpenRouter fields, Ollama, curated Anthropic/OpenAI table); `modelAdapterFor` reads it (unknown is not agent). Verify: table-driven tests; the audit table's rows each have a test
- [x] A.4 `connections/test-connection.ts`: reachability, auth, one tool completion; error kinds `cors|auth|network|http` with hints; never logs the key. Verify: tests with a fake fetch for each failure; a test that the key is absent from every result

## B. Settings UI

- [x] B.1 Split `LLMSettings.tsx`: preset picker, short form, model picker with badges, collapsed _Advanced_, Test connection checklist. Verify: component tests; the create/list/select flows unchanged
- [x] B.2 i18n en and pt-BR for every new string, including each preset's `corsHint`. Verify: the i18n coverage test
- [x] B.3 Composer notice for the limited path, with reason and link to settings. Verify: component tests for proxy, unknown and false
- [x] B.4 "No tool call came back" message and the override offer in the agent's first step. Verify: run-turn/store test with a prose-only model

## C. Providers and presets data

- [x] C.1 Refresh `MODEL_PRESETS` (Claude 5 family: `claude-fable-5-2`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`; current OpenAI models) as the offline fallback; keep older ids selectable. Verify: preset tests
- [x] C.2 OpenRouter attribution headers from the preset (generic, no user data). Verify: header test
- [x] C.3 `openai-responses-adapter.ts` behind `ModelAdapter`, off unless its tests and a live check pass. Verify: stream tests like the other adapters; if not ready, record it as deferred and leave the preset on chat.completions. _As built:_ written and tested against documented event shapes (no key to record a real stream), **shipped off** (`OPENAI_RESPONSES_ENABLED = false`); enabling it waits on E.4 with a real key

## D. External agents

- [x] D.1 `docs/guides/ai-agents.md`: OpenCode recipe (MCP config, pairing), and the same shape for other MCP clients; OpenRouter and Ollama recipes with CORS notes. Verify: a test that the documented command and tool names exist in `mcp/`
- [x] D.2 Spike: run `opencode serve` and check CORS/preflight with basic auth from a page, streaming of session events, and what a turn looks like. Record go/no-go in `design.md`. Verify: the notes name the observed behaviour, not assumptions
- [ ] D.3 (waiting for the user's decision; see design §9) Only on go: ADR for the companion connection kind and its adapter; otherwise skip and say so

## E. Envelope and docs

- [x] E.1 Proxy contract v2 (tools, images, tool-call events) written in `docs/guides/ai-agents.md` as the condition to retire the envelope
- [x] E.2 CHANGELOG, ADR-0019 status stays Proposed; update `docs/concepts/ai-integration.md`
- [x] E.3 Full gates: typecheck, lint, prettier, tests, build; `mcp` tests; `plugins:sync-check`
- [ ] E.4 (script: [live-check.md](live-check.md)) Live check in a browser: pick OpenRouter (or a local Ollama), test connection, one agent turn. Needs a real key or a local model; record what could not be checked
