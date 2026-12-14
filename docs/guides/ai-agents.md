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
