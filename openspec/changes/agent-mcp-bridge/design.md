# Design

## 1. Protocol (v1)

JSON over WebSocket. The tab sends `{ type: "hello", protocol: 1, token, app: { version } }`; the
server answers `{ type: "welcome" }` or closes with code 4001. Then the server sends requests
`{ type: "request", id, method, params }` and the tab answers `{ type: "response", id, result }`
or `{ type: "response", id, error: { code, message } }`. Methods and their params/results are
typed in `protocol.ts` (a discriminated map). The server times a request out after 30 s.

| method                | params                                            | result                                                                       |
| --------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------- |
| `languages.list`      | —                                                 | `LanguageSummary[]` (label resolved)                                         |
| `languages.guide`     | `{ language }`                                    | `{ guide }`                                                                  |
| `languages.validate`  | `{ language, text }`                              | `{ problems }` (messages resolved, English)                                  |
| `diagrams.list`       | —                                                 | `{ id, name, folder, elements, flows }[]`                                    |
| `diagrams.get`        | `{ id, as? }`                                     | outline (elements, connections, flows) and `text` when `as` names a language |
| `diagrams.render`     | `{ language, text, diagramId?, newDiagramName? }` | `{ diagramId, added, problems, warnings }`                                   |
| `diagrams.export`     | `{ id, language }`                                | `{ text }`                                                                   |
| `diagrams.screenshot` | `{ id }`                                          | `{ png: base64 }`                                                            |

Problems and labels are resolved to English for the agent (guides are English, ADR-0015).

## 2. Server (`mcp/`)

- `bridge.ts`: `ws` server on `127.0.0.1:<port>`; accepts one authenticated tab (a new one
  replaces the old); `call(method, params)` → promise with timeout; `status()`.
- `tools.ts`: the MCP tools with zod schemas; each forwards one request and formats the result as
  text (and an image for the screenshot). When no tab is connected every tool returns the pairing
  link and how to open it.
- `index.ts`: stdio transport; reads `STRUCTURA_MCP_PORT`, `STRUCTURA_MCP_TOKEN`,
  `STRUCTURA_URL` (default `http://localhost:8080`).
- `protocol.ts`: a copy of the app's file; `npm run sync-protocol` copies it and a host test fails
  when they differ.

## 3. Tab (`src/features/agent-bridge/`)

- `pairing.ts`: parses `?agent=<port>.<token>` (port 1024–65535, token ≥ 16 url-safe chars),
  removes it from the URL with `history.replaceState`. Loopback only by construction (the URL is
  built here).
- `client.ts`: the socket, the hello, dispatch to handlers, a tiny status store
  (`idle | connecting | connected | closed`) for the chip.
- `handlers.ts`: one function per method, all through public entries: the language service,
  `useDiagramStore` actions, `toDiagramSnapshot`, `importLanguageText` (validate, one undo step,
  layout), a navigation callback, and the capture registry.
- `capture.ts`: `setCanvasHooks({ fit, capture })`; the workspace registers `fitView` and a
  **viewport** PNG when its React Flow instance is ready. `diagrams.screenshot` opens the diagram,
  waits (≤ 5 s) for its canvas, fits it and captures what is on screen; `diagrams.render` fits the
  result into view. Found while testing in a real browser: the export's "full" framing reads child
  node positions as absolute (`computeFullBounds`), which mis-frames diagrams with nested panels —
  a pre-existing bug of the PNG export, left for its own fix.
- `AgentBridge.tsx`: mounted inside the router; reads the pairing once, connects, renders the chip.
