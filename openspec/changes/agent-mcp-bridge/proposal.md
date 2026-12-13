# Proposal

## Why

The language contract (ADR-0015) lets Structura validate and draw text in any registered
language, but no AI agent can reach it: Structura runs in a browser tab with no backend. An
architect working in Claude Code, Cursor or Codex should be able to say "draw the solution as a
C4 container diagram and the checkout as a sequence" and see it appear in their own workspace,
laid out and ready to refine. ADR-0016 records the channel; this change builds it.

## What Changes

- **`mcp/` — `structura-mcp`**, a Node MCP server (stdio) that is only a bridge: a loopback
  WebSocket with a pairing token, and tools that forward to the tab:
  `structura_status`, `structura_list_languages`, `structura_get_guide`, `structura_validate`,
  `structura_list_diagrams`, `structura_get_diagram`, `structura_render`, `structura_export`,
  `structura_screenshot`. Tool descriptions steer the agent: read the guide, validate, render,
  look at the screenshot, fix.
- **`src/features/agent-bridge/`** in the app: the shared protocol, a client that connects when the
  app is opened with `?agent=<port>.<token>`, the request handlers (language service, store,
  navigation, canvas capture), and an "Agent connected" chip with disconnect.
- **Canvas capture**: the workspace registers a PNG capture of the diagram on screen, which the
  bridge uses for screenshots.

## Non-Goals

- Deleting or editing existing elements from an agent; settings; files.
- A skill file (the follow-up: a `structura-architect` skill that drives these tools).
- Headless rendering without an open tab; remote (non-loopback) bridges.
- Persisting the pairing.

## Capabilities

### New Capabilities

- `agent-bridge`: the MCP server, the protocol, the tab's client and handlers.

## Impact

- New `mcp/` package (deps: `@modelcontextprotocol/sdk`, `ws`, `zod`); new
  `src/features/agent-bridge/`; `src/App.tsx` (mount); `pages/workspace/WorkspaceContent.tsx`
  (capture registration). i18n en + pt-BR. No persistence or schema change.
- Docs: ADR-0016, `mcp/README.md`, `docs/guides/ai-agents.md`, CHANGELOG, AGENTS.md structure.
