# structura-mcp

An MCP server that lets an AI agent (Claude Code, Cursor, Codex, any MCP client) draw in
**Structura**, the architecture diagramming tool open in your browser. The agent writes text —
Mermaid flowcharts, sequences, `architecture-beta`, C4, `erDiagram`, `stateDiagram`, `classDiagram`, `block-beta`, or a plugin language such as
opscr — and Structura validates it, lays it out with its own engine, and shows it in your
workspace as one undo step. See [ADR-0016](../docs/adr/0016-agent-bridge.md).

It is a bridge, not an engine: it knows no language. Everything runs in your Structura tab, and
nothing leaves your machine — the server listens on `127.0.0.1` only.

## Set up

```sh
cd mcp && npm install && npm run build
```

Claude Code:

```sh
claude mcp add structura -- node /path/to/Structura/mcp/dist/index.js
```

Any MCP client: run `node mcp/dist/index.js` over stdio.

| Variable              | Default                           |                                                              |
| --------------------- | --------------------------------- | ------------------------------------------------------------ |
| `STRUCTURA_URL`       | `http://localhost:8080/workspace` | where your Structura is (the dev server, or your deployment) |
| `STRUCTURA_MCP_PORT`  | `7341`                            | the loopback port the tab connects to                        |
| `STRUCTURA_MCP_TOKEN` | random per run                    | pin it to keep one pairing link across restarts              |

## Connect a tab

The first tool call tells the agent you are not connected and gives it a link such as
`http://localhost:8080/workspace?agent=7341.<token>`. Open it in the browser where you use
Structura. The tab connects, removes the token from the address bar, and shows **"An AI agent is
connected"** in the bottom-left corner; click its × to disconnect. Opening the link in another tab
moves the agent there.

## Tools

| Tool                       | What it does                                                                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `structura_status`         | connected or not, and the pairing link                                                                                                                            |
| `structura_list_languages` | the languages this Structura reads (built in and from plugins)                                                                                                    |
| `structura_get_guide`      | how to write one: what each construct becomes, examples, limits                                                                                                   |
| `structura_validate`       | problems with a stable code, the line and a fix — without drawing                                                                                                 |
| `structura_list_diagrams`  | the workspace's diagrams                                                                                                                                          |
| `structura_get_diagram`    | a diagram's elements, connections and flows; optionally as text                                                                                                   |
| `structura_render`         | draws text into a new or existing diagram, laid out, one undo step; `kind: "guided"` for a journey; `review: "propose"` leaves it for the user to Keep or Discard |
| `structura_export`         | a diagram written in a language                                                                                                                                   |
| `structura_screenshot`     | a PNG of the whole diagram, to check the result                                                                                                                   |
| `structura_add_icon`       | adds a sanitized SVG to the icon library, referenced as `icon:<name>`                                                                                             |

An agent may add and read. It cannot delete or change what is there, touch settings or files.

## The structura-architect skill

[`skills/structura-architect`](skills/structura-architect/SKILL.md) teaches an agent to use these
tools well: a short interview, a plan of focused views (context, containers, a deployment with real
catalog icons, a sequence per key flow, the data model), validate → render → screenshot → fix, and
the same names in every view. Install it where your agent reads skills, e.g. for Claude Code:

```sh
cp -R mcp/skills/structura-architect ~/.claude/skills/
```

Its icon list is generated from Structura's element packs (`npm run build-icons`), and a test in the
app checks that every icon it lists, and every view template, is read by Structura as intended.

## Develop

```sh
npm test               # bridge and tools against a fake tab
npm run sync-protocol  # copy ../src/features/agent-bridge/protocol.ts here
```

The end-to-end test (this server against the real tab client, store and languages) lives in the
app: `src/features/agent-bridge/bridge.e2e.test.ts`.
