# Drawing with AI agents

Structura is meant to be where an architect sees and refines what an agent drew. The agent writes
text in a language Structura reads; Structura validates it, lays it out and adds it to your
workspace. Three pieces make this work:

1. **Languages** ([ADR-0015](../adr/0015-languages-as-contributions.md)) — Mermaid is built in
   (flowchart, sequence, `architecture-beta`, C4, `erDiagram`); plugins add more (opscr). Each has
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
OpenAI models, and with a custom OpenAI-compatible endpoint whose connection says its model takes
tool calls (_The model takes tool calls_ in the connection settings). The team proxy has no tool use:
there the chat answers as it always did.

Everything the chat draws is a **proposal**: marked on the canvas and in the chat with Keep and
Discard. Each step it takes (validating, rendering, looking at its own screenshot) shows in the thread,
and Stop ends the turn. When the chat draws into a new diagram and opens it, the conversation moves
there with you: it is the same thread, now on that diagram. An external agent's drawing is applied directly unless you turn on **Review
what agents draw**, in the agent chip or the chat settings, which makes every render a proposal.

## Good practice for agents

- Several focused diagrams (context, containers, deployment, one sequence per flow) rather than
  one oversized diagram.
- Catalog icons over generic boxes: `logos:aws-lambda` in `architecture-beta`; in C4, the cloud
  service as the technology (`"AWS Lambda"`, `"Amazon RDS"`), which Structura draws with its icon
  ([ADR-0017](../adr/0017-typed-catalog-first-agent-diagrams.md)).
- Panels that mean something: bounded contexts (`Boundary(…, "bounded context")`) and quanta
  (`group x(quantum)`) get their own outline and legend entry.
- Value streams and processes as guided journeys: `structura_render` with `kind: "guided"` and a
  `swimlane-beta` text (lanes, and `%% phases:` for the stages).
- An organisation's own systems can have their own icon: `structura_add_icon` once, then
  `icon:<name>`. Icons are sanitized and only added, never replaced.
- Validate before rendering; fix by the problem's code and line.
- Look at the screenshot before saying a diagram is done.
