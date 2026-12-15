# ADR-0018 — Structura is a host-agnostic engine: one host API, many transports, the chat as one client

**Status:** Proposed

## Context

ADR-0016 let an external agent (Claude Code, Cursor, Codex) draw in the open tab through an MCP
bridge. Using it showed that an agent is only one of the ways people want to use Structura:

- an **external agent** that reads the user's repository (Terraform, ADRs, code) and draws what it
  finds, with Structura as the viewer;
- a **person working in Structura**, with a chat inside it, who has no external agent;
- a **host application** that embeds Structura (a docs site, an IDE, a wiki) and has its own chat,
  or none.

Today each of these has its own channel, and none shares code with another:

| Channel | Protocol | What it can do |
| --- | --- | --- |
| Agent bridge (ADR-0016) | WebSocket, `agent-bridge/protocol.ts` | validate and render a language, list, read, export, screenshot, add icons. No review. |
| In-app chat | one provider call, JSON envelope of `ADD_NODE`/`ADD_EDGE` | edit nodes and edges with Accept / Reject. No language, no screenshot, no agent loop. |
| Embed preview | `postMessage`, `STRUCTURA_*` (`embed/protocol.ts`) | draw an importer graph read-only. |
| Embed editor | `postMessage`, `applyChanges` + snapshots (`embed/editor/protocol.ts`) | change the diagram with the plugin vocabulary. No language, no review. |

Each answers a different subset of the same questions, so a capability built for one (reviewable
suggestions in the chat, languages and layout in the bridge) does not reach the others, and the
chat — the surface a person actually sees — is the least capable at drawing. ADR-0016 rejected the
embed protocol for agents because a Node process is not an iframe; that remains true of the
transport, not of the operations.

The project's own constraint (`docs/concepts/ai-integration.md`) is that external tools get the
reviewed, undoable contract rather than store access, and that the AI is a user, not a subsystem.
The bridge as built applies directly (one undo step), without the review the chat has.

## Decision

**1. One capability contract: the Structura host API.** The typed request/response map of the agent
bridge — `languages.list|guide|validate`, `diagrams.list|get|render|export|screenshot`,
`icons.add` — is the contract every channel serves, with its own version (`HOST_API_VERSION`,
semver, the rules the plugin API already follows: additions are minor, removals and meaning changes
are major). It is JSON in and out, and language-agnostic by construction: languages are
contributions (ADR-0015), so the API names none.

**2. Transports are adapters; handlers are written once.** A transport carries
`request(method, params) → result` and nothing else. Three are in scope:

- `direct` — in-process, a function call. The chat, tests and plugins use it.
- `websocket` — loopback, paired by token (ADR-0016). Unchanged, now a transport over the same
  handlers.
- `postMessage` — a host page and the embed iframe, with an origin allow-list. The embed editor
  gains the host API methods next to its `applyChanges`; the preview stays as it is.

**3. Review belongs to the user's policy, not to the caller.** `diagrams.render` can leave what it
drew as a **proposal**: applied, marked, and offered with Keep / Discard through the chat's existing
pending-suggestion mechanism. The caller may ask for review; the tab may require it (a setting,
"review what agents draw"), and the tab's policy wins. The in-app chat always reviews. External
agents keep ADR-0016's behaviour by default (applied as one undo step) until the user turns the
setting on. Agents still only add and read; Discard is the user's action, not the API's.

**4. The in-app chat is a client of the host API, not a parallel implementation.** It gets a
model loop with the provider's native tool use, and its tools are the host API under the same names
the MCP server exposes (`structura_render`, `structura_validate`, …), so the `structura-architect`
skill works unchanged in both places and is bundled as the chat's prompt. The model is behind a
`ModelAdapter` (stream messages and tools, receive text and tool calls), implemented for Anthropic and
for OpenAI-compatible endpoints (a custom endpoint only when its connection says its model takes tool
calls), and a third a host can supply. The team proxy has none: its contract carries no tools. The single-shot JSON
envelope stays as a fallback for a provider with no tool use, and is retired in a later change.

**5. Embedding becomes an SDK, iframe-first, with a model the host brings.** `structura-embed`
is to be published as a package: a typed client over the `postMessage` transport plus the built
assets, so a host calls `render`, `screenshot`, `list` without knowing the wire format. The chat in
an embed is optional, and its model is **bring-your-own**: the host passes a `ModelAdapter` (or a
proxy URL) or shows no chat and drives the API with its own agent. An in-process React component
(`<StructuraCanvas>`, `<StructuraChat>`) is **not** the first step: see the consequences.
*Status:* the typed client is `packages/structura-embed` (`createEditor`, `createViewer`); it is built
and tested but not yet published to npm, and ships no assets (the allowed origins are fixed when the
embed is built).

**6. Capabilities, not blanket access.** Each session — a WebSocket pairing, a postMessage host —
is granted scopes: `read` (list, get, export, guides, validate), `draw` (render), `icons`,
`screenshot`. The embed's allowed origins (`VITE_EMBED_ALLOWED_ORIGINS`) gain a scope per origin;
a pairing grants all four by default, as the user opened the link themselves. A call outside the
session's scopes fails with `forbidden`. Nothing in any scope deletes or edits what exists.

**7. MCP stays.** `structura-mcp` becomes a thin MCP façade over the `websocket` transport. A user
who lives in Claude Code or Cursor loses nothing, and keeps the repository-aware agent the chat
cannot be.

**Not decided here.** The wire protocol for streaming agent turns to a host (AG-UI is a candidate
and assistant-ui already speaks it), companion transports for an external agent driven from the chat
(Claude Code Channels, ACP, the Agent SDK), and an in-process React library. Each gets its own ADR
when its change is proposed.

## Consequences

- (+) One place defines what Structura can do for an agent, a person or a host. A capability built
  once (review, a new language, `icons.add`) reaches the chat, the MCP server and the embed.
- (+) The chat becomes the most capable surface: languages, the layout engine, catalog icons,
  boundaries, screenshots. What the user saw as "the chat draws worse than the agent" goes away.
- (+) Agents' output becomes reviewable, closing the gap with `docs/concepts/ai-integration.md`.
- (+) A host with its own chat can use Structura without ours, and a host with none can embed ours.
- (−) **The host API becomes a public contract.** Until now the bridge protocol was private and
  copied between two packages by a script. A published SDK promises stability to sites we do not
  control. The version policy above is the answer, and the surface is deliberately the existing
  nine methods and one icon method, not a wider one.
- (−) **Native tool use is provider work** (Anthropic, OpenAI-compatible, the proxy, custom), and
  threads persist tool calls and results, a change to the stored thread format. Threads written
  before it display as they did; the format is versioned.
- (−) **The chat runs tools in the browser with the user's key.** Cost and prompt injection become
  the chat's problem: a step limit, a stop button, and diagram or imported text always treated as
  data, never as instruction.
- (−) **No in-process library yet.** The app is a single page with singleton stores, a router that
  drives the active diagram (found the hard way in ADR-0016's handlers), IndexedDB persistence and a
  global i18n. Extracting React components that coexist with a host's own React, stores and styles is
  a long road. An iframe is isolated, already built (`dist-embed`), already origin-checked, and
  enough for every use above. The cost is a frame boundary and one message hop per call.
- (−) The embed editor's two protocols (`applyChanges` and the host API) coexist until a later
  change folds one into the other.
