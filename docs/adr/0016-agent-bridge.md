# ADR-0016 — AI agents reach Structura through a local MCP bridge the user opens

**Status:** Proposed

## Context

ADR-0015 made text languages contributions so that an AI agent can draw in Structura through
text: list the languages, read a guide, validate, render. What is missing is the channel between
an agent (Claude Code, Cursor, Codex — MCP clients running on the user's machine) and Structura.

Structura has no backend (ADR-0007): the model, the parsers, the layout engine (one, AGENTS.md)
and the canvas live in a browser tab. Whatever the agent calls must end up executing **there**.
Three channels exist or could:

- **The collaboration relay** (ADR-0011/0012). An agent could join a session as a peer. But the
  relay carries field-level patches of a model the peer already holds; an agent that only has text
  would have to parse, place and size on its own — exactly what the single layout engine and the
  language contract forbid. And it needs a relay deployed and a session started.
- **The embed protocol** (`postMessage`). It only reaches a page that hosts Structura in an
  iframe, which a Node process is not.
- **A local bridge.** A small process speaks MCP to the agent and a WebSocket to the tab; the tab
  executes. Nothing leaves the machine.

## Decision

**An MCP server (`mcp/`, `structura-mcp`) is a bridge, not an engine.** It speaks MCP over stdio
to the agent and listens on a loopback WebSocket for the tab. It knows no language, no element
type and no layout: every tool is a request the tab answers with the language service (ADR-0015),
the store and the canvas.

**The user opens the bridge, the tab connects out.**

- The server listens on `127.0.0.1` only (port `7341`, `STRUCTURA_MCP_PORT`), with a pairing token
  generated per run (`STRUCTURA_MCP_TOKEN` to pin one). It gives the agent a link to show the user:
  Structura's URL with `?agent=<port>.<token>`.
- The tab connects only from that link (the parameter is read once and removed from the URL), only
  to `127.0.0.1`/`localhost`, and shows a visible "Agent connected" chip with a disconnect button.
  Nothing about the bridge is persisted.
- One tab at a time: a second connection replaces the first.

**What an agent may do (protocol v1).** List languages and read guides; validate text; list and
read diagrams (with their text in a language); create a diagram; render text into a diagram (new
or existing, one undo step, laid out by the canvas); export a diagram in a language; capture a PNG
of a diagram (opened on the canvas for it). No deletes, no file access, no settings — an agent
adds and reads; removing stays the user's.

**The protocol is one shared file** (`src/features/agent-bridge/protocol.ts`), copied into `mcp/`
and held identical by a test, like the plugin types.

## Consequences

- (+) Agents draw with the same parsers, catalog and layout as a person pasting text: one path.
- (+) Local-first holds: loopback only, opt-in per session, nothing stored.
- (+) New languages reach agents with no MCP release (the tools are language-agnostic).
- (−) The tab must be open; a closed tab is an error the agent reports with the link.
- (−) A second, versioned wire protocol (beside the collab one) to keep compatible.
- (−) A loopback socket is reachable by any local process that has the token; the token is the
  boundary, so it is never logged by the tab and is regenerated per run by default.
- (−) Screenshots depend on the canvas being mounted, so capturing opens the diagram.

## Alternatives considered

- **Agent as a collaboration peer.** Rejected above: wrong level (patches, not text) and needs a
  deployed relay.
- **Headless rendering in Node** (run the layout and an SVG renderer in the MCP process). Rejected
  for now: it would fork the canvas rendering and the layout's DOM measurements, and the user would
  not see the diagram being built in their own workspace.
- **The tab listens, the MCP connects.** Impossible: a browser page cannot listen on a port.

## Amendment — 2026-12-14: the tab keeps its pairing for its session

**Context.** The tab removed the pairing from the address bar and kept it nowhere, so any reload
lost the agent: the dev server's hot reload after each saved file, a refresh, React running an
effect twice in development (the second run found no parameter). Using the bridge live, the
user had to reopen the link after almost every change.

**Decision.**

- The tab keeps the pairing in its **session storage** (through `kvStorage`'s session helpers),
  under one key. It is per tab and gone when the tab closes. The address bar is still cleaned,
  so the token is never bookmarked or shared by a copied link. A link opened again replaces it.
- A reload reconnects with it. A connection that **drops** (the MCP server restarted, the machine
  slept) is retried every 3 s, up to 20 times in a row.
- The pairing is **forgotten** when the user disconnects from the chip, and when the agent refuses
  the token (a server run that is gone). A tab that another tab replaced is not retried.

**Consequences.**

- (+) Reloads and hot reloads keep the agent connected; the user opens the link once per tab.
- (−) "Nothing persists" becomes "nothing outlives the tab": the token sits in the tab's session
  storage, readable by script on the same origin while the tab is open. It only opens a loopback
  socket to a server run that already trusts this browser, so the exposure is what the link in
  the address bar already had.
