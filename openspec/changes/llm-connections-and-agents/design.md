# Design

## 1. The audit: who reaches the envelope

`modelAdapterFor(config)` (`agent/model-adapter.ts`) returns an adapter, or null, and
`sendMessage` in `store.ts` takes the agent path only when it returns one and the app has a chat
host. A connection therefore reaches the envelope when:

| Connection                                          | Agent?       | Why                                 |
| --------------------------------------------------- | ------------ | ----------------------------------- |
| `direct` + `anthropic`                              | yes          | Messages adapter                    |
| `direct` + `openai`                                 | yes          | chat.completions adapter            |
| `direct` + `custom`, `toolUse` ticked, base URL set | yes          | same adapter, user-asserted         |
| `direct` + `custom`, otherwise                      | **envelope** | capability unknown, so assumed none |
| any provider, `proxy`                               | **envelope** | contract has no tools or images     |
| no chat host (an embed with no host API)            | envelope     | nothing to call                     |
| plugin chat context                                 | its own path | `runPluginChatTurn`, unaffected     |

So the work is about the second and fourth rows: make the capability known instead of assumed,
and make the proxy row explicit.

## 2. Presets

```ts
interface ConnectionPreset {
  id: "openrouter" | "openai" | "anthropic" | "ollama" | "lmstudio" | "openai-compatible";
  label: string; // i18n key
  protocol: "anthropic" | "openai-chat" | "openai-responses";
  baseUrl?: string; // fixed, or a default the user may change
  authHeader?: string; // default Authorization: Bearer
  modelsPath?: string; // GET, to list models and infer capabilities
  keyUrl?: string; // where to create a key
  local?: boolean; // no key required (Ollama, LM Studio)
  headers?: Record<string, string>; // OpenRouter's optional attribution headers, etc.
  corsHint?: string; // i18n key shown when the test fails with a network error
}
```

The preset table is a module of data (`connections/presets.ts`); there is no code path per
preset. `LLMConnection` gains `preset?: ConnectionPreset["id"]`. `provider` keeps its meaning (the
protocol family) so `connectionToConfig`, the providers and stored data are unchanged. A preset
only fills the existing fields, so a connection edited in _Advanced_ is just a connection.

`protocol` is derived from `provider` for existing connections (`openai`/`custom` → `openai-chat`,
`anthropic` → `anthropic`), and `openai-responses` is set only by the OpenAI preset.

## 3. Capabilities and model listing

`connections/capabilities.ts`: `inferCapabilities(preset, rawModel) → { tools?: boolean; images?:
boolean; contextTokens?: number }`, where `undefined` means unknown.

- OpenRouter: `GET {base}/models` → each entry's `supported_parameters` (contains `"tools"`) and
  `architecture.input_modalities` (contains `"image"`).
- Ollama: its model list and per-model details report capabilities; LM Studio and generic
  gateways usually report nothing, so those are unknown.
- Anthropic and OpenAI: a small curated table keyed by model-id prefix, since their `/models`
  report no capabilities. Unknown ids default to unknown.

A tri-state is kept all the way to `modelAdapterFor`: `toolUse: true` (inferred or ticked) →
agent; `false` → envelope; unknown → agent is **not** assumed, but the setup screen asks the
user to run **Test connection**, which makes one real call with a trivial tool and records the
result as the capability.

**Test connection** performs, in order: the model list request (reachable, key accepted, CORS), then
for the chosen model a one-token completion with one dummy tool. It returns a small structured
result (`reachable`, `authOk`, `models`, `tools`, `images`, `error?: { kind: "cors" | "auth" |
"network" | "http"; hint }`) rendered as a checklist. A `TypeError: Failed to fetch` is reported
as probable CORS with the preset's `corsHint` (for Ollama: set `OLLAMA_ORIGINS`).

The model list is cached per connection in `kvStorage` (not in the connection record) with a short
TTL; failure never blocks saving, since typing a model id stays possible.

## 4. Adapters

- `anthropic-adapter.ts`: unchanged apart from preset-driven base URL; model ids refreshed.
- `openai-adapter.ts` (chat.completions): used by OpenRouter, Ollama, LM Studio and other
  compatible endpoints. OpenRouter's optional `HTTP-Referer` and `X-Title` headers come from the
  preset (generic values, never the user's data).
- `openai-responses-adapter.ts` (new): the OpenAI preset only. Maps Responses output items
  (message, function_call) to the same `ModelEvent`s and function results back as
  `function_call_output`. Gate before enabling it by default: the same recorded-stream tests the
  other adapters have, and a live check. If it is not ready, the OpenAI preset keeps
  chat.completions and the adapter ships off.

`modelAdapterFor` becomes: proxy → null; protocol anthropic → Anthropic adapter; openai-responses
→ Responses adapter; openai-chat → compatible adapter when tools are known true (or the
provider is the first-party OpenAI); else null.

## 5. The envelope, named

When `modelAdapterFor` is null the chat does what it did, and the composer shows a short notice
("simple edits only: this connection does not use tools") with the reason (proxy, or capability
unknown/false) and a link to the connection's settings. Nothing about its behaviour changes. The
team proxy contract v2 (request `tools`, `images`; response tool-call events) is documented in
`docs/guides/ai-agents.md` as the condition to retire the path.

## 6. External agents

**As a client (already works).** OpenCode is an MCP client; its config points at `structura-mcp`
and the pairing flow is unchanged. This change adds the recipe to the docs and a test that the
documented config snippet matches the server's actual command and tool names. The same snippet
shape covers other MCP clients.

**From the chat (spike, decision gate).** `opencode serve` exposes an HTTP server with an OpenAPI
3.1 spec (`/doc`) and optional basic auth (`OPENCODE_SERVER_PASSWORD`); ACP is a separate stdio
mode. The spike answers, with a real server: can a browser tab call it (CORS and preflight with an
Authorization header), can it stream a session's events, and can the chat show an agent turn
(text, tool use) without new UI. **Go:** a `companion` connection kind whose adapter targets
that server, behind a new ADR. **No-go:** record why, keep the docs recipe, stop. Either result is
a deliverable; no code for the transport lands without a go.

## 7. Settings UI

`LLMSettings.tsx` (704 lines) is split: a preset picker (cards), a short form (key, model picker
with capability badges), a collapsed _Advanced_ (base URL, auth header, extra headers and params,
capability overrides), and the Test connection checklist. Every string through i18n in en and
pt-BR; the existing "create" flow, the connection list and the selector keep their behaviour.

## Risks

- Browser CORS differs per service and cannot be probed without a call; the test result and the
  hints are the mitigation, and a server-side proxy stays the answer for strict environments.
- A service may advertise tools for a model that mishandles them; the override and a "no tool
  call came back" message in the first agent step are the mitigation.

## 8. Measured CORS, as built (2026-12-14)

Measured from a page on `localhost` in Chrome, with a fake key (a 401 means the preflight and the
response passed CORS; `Failed to fetch` means the browser blocked it), and with `curl` for the
preflight headers:

| Call                                                                     | Result                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anthropic `messages` with `anthropic-dangerous-direct-browser-access`    | passes (401)                                                                                                                                                                                                                                                              |
| Anthropic `messages` **without** it                                      | **blocked**: the old single-shot provider never sent it, and is fixed                                                                                                                                                                                                     |
| Anthropic and OpenAI `models` (GET)                                      | pass                                                                                                                                                                                                                                                                      |
| OpenAI `chat/completions` and `responses`                                | the **preflight passes** (`authorization, content-type`), but a 401 to the POST carries no `Access-Control-Allow-Origin`, so a wrong key shows as `Failed to fetch`. Test connection lists models first (GET, which does carry it), so the auth failure is reported there |
| OpenRouter `chat/completions`, with and without `X-Title`/`HTTP-Referer` | pass (401); its preflight allows both headers                                                                                                                                                                                                                             |
| OpenRouter `models`                                                      | pass, 469 models with their capabilities                                                                                                                                                                                                                                  |

Not measured: a successful completion on any of them (no key), so the success path's response
headers are still assumed. The Responses adapter is **off** for that reason and because a
stateless call with a reasoning model may need its reasoning items sent back.
