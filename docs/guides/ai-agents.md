# Drawing with AI agents

Structura is meant to be where an architect sees and refines what an agent drew. The agent writes
text in a language Structura reads; Structura validates it, lays it out and adds it to your
workspace. Three pieces make this work:

1. **Languages** ([ADR-0015](../adr/0015-languages-as-contributions.md)) — Mermaid is built in
   (flowchart, sequence, `architecture-beta`, C4, `erDiagram`, `stateDiagram`, `classDiagram`,
   `block-beta`); plugins add more (opscr). Each has
   a guide for agents and validation with codes and fixes. See
   [adding a language](adding-a-language.md).
2. **The bridge** ([ADR-0016](../adr/0016-agent-bridge.md)) — [`mcp/`](../../mcp/README.md), an
   MCP server that connects the agent to your open tab through a loopback socket you pair by
   opening a link.
3. **The same path as a person** — what the agent renders goes through the code that handles a
   paste or the Import modal: one undo step, laid out, selected.

## A session

> Draw our checkout: a C4 container view and the payment as a sequence.

The agent calls `structura_status` (and shows you the pairing link once), reads the Mermaid guide,
writes a `C4Container` block, validates it until clean, renders it as a new diagram "Checkout —
containers", looks at it with `structura_screenshot`, then does the same with a `sequenceDiagram`
for the payment. You see both appear in your workspace and keep editing them by hand.

## Use it from your own agent

Any MCP client works the same way: it runs the bridge over stdio and you pair the tab once by
opening the link the first tool call prints. Build the bridge first (`cd mcp && npm install && npm run build`),
then register `node /absolute/path/to/Structura/mcp/dist/index.js`.

### OpenCode

```sh
opencode mcp add structura --global \
  --env STRUCTURA_URL=http://localhost:8080/workspace \
  -- node /absolute/path/to/Structura/mcp/dist/index.js
```

This writes the server into OpenCode's config:

```json
{
  "mcp": {
    "servers": {
      "structura": {
        "type": "local",
        "command": ["node", "/absolute/path/to/Structura/mcp/dist/index.js"],
        "environment": { "STRUCTURA_URL": "http://localhost:8080/workspace" }
      }
    }
  }
}
```

`opencode mcp list` shows it and its status. Ask OpenCode to draw ("draw our checkout as a C4
container view"); its first `structura_status` call returns the pairing link. Open it in the browser
where you use Structura. Everything it draws is one undo step, or a proposal to Keep or Discard when
**Review what agents draw** is on. `STRUCTURA_URL` is your deployment or the dev server;
`STRUCTURA_MCP_PORT` and `STRUCTURA_MCP_TOKEN` are described in the [bridge README](../../mcp/README.md).

Other MCP clients (Claude Code, Cursor, Codex) use their own `mcp add`/config syntax with the same
command and variables; for Claude Code: `claude mcp add structura -- node /absolute/path/to/Structura/mcp/dist/index.js`.

### The chat with OpenRouter or Ollama

In the editor's chat settings pick a preset, paste the key, and only then are the account's models
listed (a local server needs no key, so its models are listed at once). **Test connection** checks
the endpoint, the key, the model, a tool call and image input, and says what is unknown.

- **OpenRouter**: works from a browser tab (CORS allows it, including the app-name header Structura
  sends). Pick a model whose badges say it takes tool calls to get the full drawing workflow.
- **Ollama / LM Studio**: the server runs on your machine at `http://localhost:11434/v1` and
  `http://localhost:1234/v1`. If the browser refuses the connection, the server has to allow
  Structura's origin (for Ollama, the `OLLAMA_ORIGINS` setting). Small local models often lack tool
  calls: the badge says so, and the chat then answers with the simple-edits path only.

## The chat inside Structura

The same host API serves the chat in the editor, so a person without an external agent gets the same
workflow: the chat runs the `structura-architect` skill as its prompt and draws through the same tools
(`structura_validate`, `structura_render`, `structura_screenshot`…). It works with Anthropic and
OpenAI models, OpenRouter, local runtimes, and a custom OpenAI-compatible endpoint whose model takes
tool calls (read from the endpoint when it says, or set under _Advanced_). The team proxy has no
tool use until it speaks [contract v2](#the-team-proxy-contract-v1-and-v2): there the chat answers
as it always did, and says so.

Everything the chat draws is a **proposal**: marked on the canvas and in the chat with Keep and
Discard. Each step it takes (validating, rendering, looking at its own screenshot) shows in the thread,
and Stop ends the turn. When the chat draws into a new diagram and opens it, the conversation moves
there with you: it is the same thread, now on that diagram. An external agent's drawing is applied directly unless you turn on **Review
what agents draw**, in the agent chip or the chat settings, which makes every render a proposal.

## The team proxy: contract v1 and v2

A team that does not hand out keys runs an HTTP proxy that Structura calls (`VITE_LLM_PROXY_URL`,
path `VITE_LLM_PROXY_PATH`, default `/llm/chat`). Structura ships no proxy; this is the contract.

**v1 (what Structura speaks today).** `POST` JSON
`{ provider, model, messages: [{ role, content }], systemPrompt }`. The reply is either
`{ "message": "…" }` or a `text/event-stream` whose `data:` lines carry a text delta
(`choices[0].delta.content`, `delta.text`, `text` or `message`) and optionally a `finish_reason`, ended
by `data: [DONE]`. No tools and no images: a connection through the proxy therefore uses the
"simple edits only" path (the JSON envelope), not the agent loop.

**v2 (the condition to retire that path; a proposal, not yet implemented).** The same endpoint speaks
the OpenAI chat-completions shape, which is the common denominator of the providers behind it:

1. **Tools.** The request may carry `tools` (function definitions) and `tool_choice`; messages may be
   `role: "assistant"` with `tool_calls` and `role: "tool"` with `tool_call_id` and the result text.
2. **Images.** A user message's `content` may be an array with `{ "type": "image_url", … }` parts
   (a data URL), used for the screenshot the agent takes of its own drawing.
3. **Streamed tool calls.** The stream carries `delta.tool_calls` fragments (index, id, function
   name, argument text) and ends the step with `finish_reason: "tool_calls"`; `"stop"` ends the turn.
4. **Capabilities.** A `GET` on the same path's base (`…/capabilities`) answers
   `{ "tools": boolean, "images": boolean }` per model, so Structura reads what the proxy can do
   instead of guessing; an unknown answer keeps the envelope.
5. **Errors** keep the status codes of v1 (the body text reaches the user) and add nothing else.

Structura moves a proxy connection to the agent loop only when the capabilities say so; until a proxy
implements v2, nothing changes for it. Keys stay in the proxy: the browser never sees them.

## Good practice for agents

- Several focused diagrams (context, containers, deployment, one sequence per flow) rather than
  one oversized diagram.
- Catalog icons over generic boxes: `logos:aws-lambda` in `architecture-beta`; in C4, the cloud
  service as the technology (`"AWS Lambda"`, `"Amazon RDS"`), which Structura draws with its icon
  ([ADR-0017](../adr/0017-typed-catalog-first-agent-diagrams.md)).
- Panels that mean something: bounded contexts (`Boundary(…, "bounded context")`) and quanta
  (`group x(quantum)`) get their own outline and legend entry.
- Value streams with their measures as the `value-stream` kind (`kind: "value-stream"`: a line per
  step, `CT`, `WT`, `C&A`; the lead time and flow efficiency are added up for you), DDD context maps
  as the `context-map` kind (`Orders -> Billing : Customer/Supplier`).
- Processes as guided journeys: `structura_render` with `kind: "guided"` and a
  `swimlane-beta` text (lanes, and `%% phases:` for the stages).
- An organisation's own systems can have their own icon: `structura_add_icon` once, then
  `icon:<name>`. Icons are sanitized and only added, never replaced.
- Validate before rendering; fix by the problem's code and line.
- Look at the screenshot before saying a diagram is done.
