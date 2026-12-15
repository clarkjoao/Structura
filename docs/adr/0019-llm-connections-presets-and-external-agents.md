# ADR-0019 — LLM connections are presets over three wire protocols; external agents drive Structura, they are not models

**Status:** Proposed

## Context

The chat became an agent over the host API (ADR-0018). Its model is chosen by a *connection*:
`mode` (direct | proxy), `provider` (openai | anthropic | custom), a key, a model, and for a custom
endpoint a base URL, auth header, extra headers, extra params and two hand-ticked capability boxes
(`toolUse`, `imageInput`). Using it showed three problems.

1. **Only two things still reach the legacy JSON-envelope path** (`store.ts` `sendMessage` →
   `modelAdapterFor`): a connection in `proxy` mode (its contract has no tools or images), and a
   `custom` connection that did not tick `toolUse` or has no base URL. Anthropic and OpenAI direct
   are already agents. The envelope is therefore a proxy and custom-endpoint problem, not a general
   one.
2. **Setting up is a form for people who know the wire protocol.** The common cases (OpenRouter,
   a local Ollama or LM Studio, OpenAI, Anthropic) are all "base URL + key + model", yet the user
   picks a provider enum, a mode, an auth header and capability boxes. The right answers for
   `toolUse` and `imageInput` are published by the services themselves and are not read.
3. **Presets are stale and closed.** `MODEL_PRESETS` is a hard-coded list of three vendors' models
   and a `custom` bucket; OpenRouter, which fronts hundreds of models behind one key, can only be
   entered as "custom".

The user also wants other agents (OpenCode, and agents like it) to work with Structura.

## Decision

**1. Three wire protocols, many presets.** The code speaks three protocols and no more:
`anthropic` (Messages API), `openai-chat` (chat.completions with tools — what OpenRouter, Ollama,
LM Studio, vLLM and most gateways implement) and, later, `openai-responses`. A **preset** is data,
not code: `{ id, label, protocol, baseUrl, authHeader, modelsPath, keyUrl, local?, headers?, … }`.
OpenRouter, OpenAI, Anthropic, Ollama, LM Studio and "other (OpenAI-compatible)" are presets. A
connection stores the preset id next to the existing fields, so every stored connection keeps
working and `provider` keeps meaning the protocol family.

**2. Capabilities are read, not ticked.** Setting a connection up lists the endpoint's models and
infers, per model: tool use and image input where the service says it (OpenRouter's
`supported_parameters` and `architecture.input_modalities`; Ollama's per-model capabilities), and a
curated table for Anthropic and OpenAI. The two checkboxes stay as an override under *Advanced*,
for an endpoint that reports nothing. A **Test connection** action makes one cheap call and says
what worked, what the model can do, and, for a browser CORS failure, what to change.

**3. Model lists are fetched; the presets are only the offline fallback.** The picker shows the
endpoint's own list (searchable, with the capabilities as badges); the bundled list shrinks to a
short fallback and is refreshed to the current families.

**4. An external agent is not a model.** OpenCode, Claude Code, Cursor and Codex run their own
loop, tools and repository access; they decide what to ask, and Structura is a surface they draw
on. They therefore reach Structura as **clients of the host API** (the MCP bridge, ADR-0016/0018),
never as a `ModelAdapter`. For OpenCode that already works through its MCP client configuration,
and this change documents and tests that setup. **Driving an external agent from the chat** (the
other direction: the user types in Structura, OpenCode answers) is a companion transport, a
separate decision: OpenCode's `serve` exposes an HTTP/OpenAPI server with optional basic auth and
a separate ACP mode, and whether a browser tab may call it (CORS, auth, streaming) is checked in a
spike inside this change before anything is committed to.

**5. The envelope path stays, named and bounded.** It is kept only as the explicit fallback for a
connection that cannot do tool use, labelled in the UI as limited ("simple edits"). Retiring it
needs the team proxy to carry tools; this change writes that contract down (proxy contract v2) but
does not retire the path.

**6. Newer provider APIs where they earn their place.** The OpenAI preset moves to the Responses
API (tool calls, reasoning items, server-side state options) behind the same `ModelAdapter`;
chat.completions stays for every other OpenAI-compatible endpoint, since that is the common
denominator. Anthropic stays on Messages and keeps its prompt cache.

## Consequences

- (+) Setting up the common cases is: pick a preset, paste a key, pick a model. Capabilities and
  CORS problems are reported instead of discovered mid-turn.
- (+) OpenRouter (and any OpenAI-compatible gateway or local runtime) gives access to many models
  without a code path each; the protocol count stays at three.
- (+) The envelope's audience shrinks to the proxy and an unreported custom endpoint, and is
  visible to the user as such.
- (+) OpenCode and similar agents are a documented, tested use of the existing bridge, with no new
  trust surface.
- (−) **The key still lives in the browser** (direct calls, as before). Presets do not change
  that, and the settings copy says so. A server-side proxy remains the answer for teams.
- (−) **Model listing is one more network call** per connection, with its own failure modes
  (CORS, auth, a gateway with no `/models`). It is optional: failure falls back to typing the id.
- (−) **Inferred capabilities can be wrong** (a gateway may advertise a parameter a model ignores).
  The override stays, and the first agent step reports a missing tool call as a capability problem
  rather than an empty reply.
- (−) A **Responses** adapter is a second OpenAI code path to maintain until chat.completions can
  be dropped for the OpenAI preset.
- (−) Driving OpenCode from the chat may not be possible from a browser without its CORS and auth
  settings; if the spike fails it ships as documentation only.
