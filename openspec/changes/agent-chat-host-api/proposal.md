# Proposal

## Why

An agent can draw in Structura through the MCP bridge (ADR-0016), and with ADR-0017 it draws good
diagrams: languages, the layout engine, catalog icons, typed panels, guided journeys. The chat
inside Structura, the surface a person sees, draws none of that. It makes one model call that
returns a JSON envelope of node and edge actions with coordinates the model computes, it cannot
render a language or look at its own result, and its reply is text only. Meanwhile three other
channels (the bridge, the embed preview, the embed editor) each have a private protocol and answer a
different subset of the same questions.

The aim is a Structura that is generic: usable by an external agent such as Claude Code, usable by
a person through a chat inside it, and embeddable by a host that has its own chat or none.
ADR-0018 records the direction. This change builds its first half: the host API as one contract,
two of its transports, review, and a chat that is a real agent client of it.

## What Changes

- **Host API core.** The bridge's handlers are extracted from the WebSocket client into a
  transport-free `createHostApi(...)`, with its own `HOST_API_VERSION`, session **scopes** (`read`,
  `draw`, `icons`, `screenshot`) and the `forbidden` error. `structura-mcp` and the WebSocket
  transport keep their behaviour and become one transport among others.
- **Transports.** `direct` (in-process call) for the chat, tests and plugins, and `postMessage` for
  the embed editor, with the existing origin allow-list extended by scopes. The embed preview is
  untouched.
- **Review.** `diagrams.render` can leave what it drew as a proposal with Keep / Discard, using the
  chat's pending-suggestion mechanism. A tab setting, "review what agents draw", makes it
  mandatory, and wins over the caller.
- **Chat agent loop.** A `ModelAdapter` with native tool use (Anthropic, OpenAI-compatible, the team
  proxy, custom), a turn runner with a step limit and cancel, and the host API as the model's tools
  under the MCP tool names. The `structura-architect` skill is bundled as the chat's prompt. The
  single-shot JSON envelope stays as a fallback for a provider without tool use.
- **Chat UI.** Tool calls render as steps in assistant-ui (status, validation problems, the
  screenshot), a Keep / Discard card for proposals, a stop button, and threads persist the tool
  parts in a versioned format.
- **Vision.** When the model supports images, the agent's screenshot is sent back so it can check
  its own drawing, as the skill's step 5 asks.

## Non-Goals

- Publishing `structura-embed` as a package, and its typed client. The `postMessage` transport and
  scopes built here are what it will use; the package is its own change.
- An in-process React library (`<StructuraCanvas>`, `<StructuraChat>`).
- Companion transports that let the chat drive an external agent (Claude Code Channels, ACP, the
  Agent SDK) and an AG-UI wire protocol.
- Removing the JSON-envelope path, and workspace-wide context for the chat.
- New diagram languages or kinds; deleting or editing existing elements from the API.

## Capabilities

### New Capabilities

- `host-api`: the contract, its transports, scopes and review.
- `agent-chat`: the chat's agent loop, tools, review UI, vision and persistence.

### Modified Capabilities

- `agent-bridge`: now a transport over the host API; behaviour unchanged.

## Impact

- `src/features/agent-bridge/` (`handlers.ts` split into the host API and the transport,
  `client.ts`, `protocol.ts`), `mcp/src/` (shared protocol copy, version, scopes).
- `src/embed/editor/` (`protocol.ts`, `EmbedEditor.tsx`): host API messages and scopes.
- `src/features/llm/` (`providers/*`, `store.ts`, `types.ts`, `llm-threads-idb.ts`, new
  `agent/` runner and `model-adapter.ts`), `src/features/canvas/chat/` and
  `src/features/llm/components/` (assistant-ui adapter and message parts).
- `mcp/skills/structura-architect/` bundled into the app, with a guard test.
- Settings (the review policy), i18n en and pt-BR, `docs/guides/ai-agents.md`,
  `docs/concepts/ai-integration.md`, `docs/guides/embedding.md`, CHANGELOG, ADR-0018.
