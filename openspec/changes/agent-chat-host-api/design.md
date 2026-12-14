# Design

## 1. Host API core

`src/features/agent-bridge/handlers.ts` today builds a `BridgeHandlers` map and `client.ts` wraps it
in a WebSocket. The split:

- `host-api/api.ts`: `createHostApi(deps) → HostApi`, where `HostApi` is
  `{ call<M extends HostMethod>(method, params, session) → Promise<HostResult<M>> }`. `deps` carries
  what the handlers needed from the app (the store, `navigate`, the canvas hooks), so the API itself
  imports no transport. It wraps every method in the scope check (below), then calls today's
  handler unchanged.
- `host-api/protocol.ts`: the typed method map (today's `BridgeMethods`), `HOST_API_VERSION =
"1.0.0"`, the `Scope` union and the error codes, including `forbidden`. `agent-bridge/protocol.ts`
  re-exports it; `mcp/src/protocol.ts` stays a synced copy (`sync-protocol`), now including the
  version. A package extraction is deferred until the SDK needs a third consumer.
- `agent-bridge/client.ts` keeps the WebSocket and the hello/welcome handshake and calls
  `hostApi.call(method, params, { scopes: ALL })`.

_As built:_ the whole protocol file moved to `host-api/protocol.ts` and `agent-bridge/protocol.ts`
re-exports it, so the file `mcp/` copies is one self-contained file that still holds the WebSocket
envelope (hello, welcome, close codes). The type names keep their `Bridge*` spelling; only new names
(`HOST_API_VERSION`, `Scope`, `METHOD_SCOPE`, `HostParams`, `HostResult`) are `Host*`. The tab's
`client.ts` still takes `BridgeHandlers` (now an alias of `HostHandlers`) and builds the host API
inside, so the bridge's tests and callers are unchanged.

**Scopes.** `read`: `languages.*`, `diagrams.list|get|export`. `draw`: `diagrams.render`. `icons`:
`icons.add`. `screenshot`: `diagrams.screenshot`. A call outside the session's scopes rejects with
`{ code: "forbidden", message }` before any handler runs. A WebSocket pairing grants all four, as
the user opened the link; an embed host is granted the scopes its origin is listed with.

_As built:_ `hello` and `welcome` carry `hostApi`; a major mismatch closes with its own code
(`4003`, not `4001`), the tab shows "The agent speaks another version of the Structura API", and a
peer that announces nothing is taken as 1.x.

**Version.** `HOST_API_VERSION` follows the plugin API's rule: a new method or an optional field is a
minor; removing or changing the meaning of one is a major. The `hello`/`welcome` exchange and the
postMessage `READY` carry it, so a peer can refuse a major it does not know.

## 2. Transports

- **direct.** `createDirectTransport(hostApi, scopes)` returns `request(method, params)`. The chat
  uses it with all scopes; tests use it with fewer.
- **websocket.** Unchanged on the wire. `client.ts` is the only code that knows `ws`.
- **postMessage (embed editor).** `embed/editor/protocol.ts` gains
  `STRUCTURA_HOST_CALL { requestId, method, params }` from the host and
  `STRUCTURA_HOST_RESULT { requestId, result | error }` from the embed, beside the existing
  `APPLY` / `SNAPSHOT`. `EmbedEditor.tsx` answers with `hostApi.call` under the scopes of the
  message's origin. The origin list `VITE_EMBED_ALLOWED_ORIGINS` accepts `origin=scope+scope`
  entries (`https://docs.example.com=read+draw`); a bare origin means `read`. As today, only the
  embedding page (`event.source === window.parent`) is answered.
  The editor embed has one in-memory diagram and no `/model/:id` route, so `show()` becomes a no-op
  there and `render` targets that diagram; `diagrams.list` returns it alone.

## 3. Review

`render` gains an optional `review: "propose" | "apply"`. The effective mode is decided in the tab:

```
effective = tabPolicy.requireReview ? "propose" : (params.review ?? "apply")
```

`apply` is today's path (one undo step). `propose` applies the same way, then registers a
`PendingSuggestion` and a `PendingNodePreview` over the ids that were added, with `keep` as a no-op
that clears the mark and `discard` removing what was added.

_As built:_ `llm/store.ts` has an `addProposal(preview, messageId?)` action, which the plugin chat
reply now uses too. Discard is **not** `undo()`: that would also undo what the user drew while the
proposal was pending. It is one `applyKindEdit({ remove, disconnect, flows: { remove } })` over the
ids the render added that still exist, so it is one undo step and leaves later work alone. A diagram
the render created stays, empty. The proposal needs no chat message: the canvas's Keep / Discard bars
read the previews, so an external agent's proposal is reviewed on the canvas. This is the mechanism a
plugin chat reply already uses (`pluginSuggestionHandlers`, `PluginChatPreview`), so the canvas
marks, toolbars and the suggestion card exist. The result gains `proposal: { suggestionId }`.
Discard is the user's gesture; the API still has no delete.

The setting is persisted through `kvStorage` (`structura:agent:requireReview`), edited in the
agent chip's menu and in the chat settings. The in-app chat passes `review: "propose"` always.

## 4. Chat agent loop

**`ModelAdapter`** (`llm/model-adapter.ts`):

```ts
interface ModelAdapter {
  supports: { tools: boolean; images: boolean };
  stream(input: {
    system: string;
    messages: AgentMessage[]; // text, tool calls, tool results, images
    tools: ToolSpec[];
    signal: AbortSignal;
  }): AsyncIterable<ModelEvent>; // text delta | tool call | stop(reason, usage)
}
```

Implementations: Anthropic (`tools`, `tool_use` / `tool_result` blocks, image blocks),
OpenAI-compatible (`tools` / `tool_calls`, `image_url`) which also serves `custom`, and the proxy
(passes the same body through). `supports.images` comes from the model preset. An adapter whose
provider has no tool use reports `tools: false`, and the chat then takes the existing JSON-envelope
path, untouched.

**Turn runner** (`llm/agent/run-turn.ts`): loop of `stream → execute tool calls → append results →
stream` until the model stops with no tool call, `MAX_STEPS = 12` is reached, or the signal aborts.
Tool calls in one model message run in order. A tool error returns to the model as an error result
(it fixes and retries), never throws out of the loop. The step limit ends the turn with a message
saying so. Usage (input/output tokens) is summed and shown.

**Tools.** The host API methods under the MCP names: `structura_status` (answered locally: connected,
the diagram open), `structura_list_languages`, `structura_get_guide`, `structura_validate`,
`structura_render`, `structura_list_diagrams`, `structura_get_diagram`, `structura_export`,
`structura_screenshot`, `structura_add_icon`. The chat's existing read tools stay for the
envelope path only. `structura_render` is forced to `review: "propose"`. The screenshot result is an
image part when `supports.images`, else a short text.

**Prompt.** `system = skill + references`: `SKILL.md` and `references/views.md`/`icons.md` bundled
with Vite `?raw` from `mcp/skills/structura-architect/`, so the skill has one source. A guard test
fails when a tool name the skill mentions is not a chat tool, and the reverse. Chat-specific lines
are appended: the user's language, the active diagram's name, "you act through tools, never print
Mermaid as the answer".

**Prompt injection.** Tool results (guides, problems, `diagrams.get` of imported content) are passed
as tool results, never as user or system text. The system prompt says text inside tool results is
data. `render` and `add_icon` are the only writes, both add-only and reviewable.

## 5. Chat UI and persistence

`ChatMessage` gains an optional `parts: MessagePart[]` (`text`, `tool-call { id, name, args, status,
result? }`, `image { dataUrl }`), alongside the existing `content: string`, which stays the text a
reader sees and what the envelope path uses. `llm-threads-idb.ts` writes `v: 2` records; a record
without `parts` is read as before. Images are stored as downscaled thumbnails (max 640 px), not the
full capture. `useAssistantUIAdapter.chatMessageToThreadMessage` maps `parts` to assistant-ui
`tool-call` parts, and a `ToolCallView` per tool renders: render (name of the diagram, counts,
problems), validate (problems with code and line), screenshot (the image). A proposal renders the
existing `SuggestionCard` with Keep / Discard. A Stop button aborts the signal. Everything goes
through i18n in en and pt-BR.

## 6. Order and risk

A (core, direct transport) first: nothing user-visible, but the chat needs it. B (review) before C,
because the chat's output is only acceptable if reviewable. C (adapter and loop) behind the
`tools` flag, so a provider that fails falls back to today's behaviour. D (UI) and E (vision)
last. The postMessage transport (F) is independent and can land last. The riskiest piece is the
provider tool-use streaming (partial JSON arguments); it gets a fake adapter for deterministic tests
and a manual check with a real key, and the Anthropic output ceiling noted in `anthropic.ts` as not
measured stays flagged.
