/**
 * The Mermaid language's guide for agents (ADR-0015). English, Markdown. It describes what this
 * build of Structura reads, not Mermaid at large.
 */
export const MERMAID_GUIDE = `# Mermaid in Structura

Structura reads a documented subset of Mermaid. A block may be fenced (\`\`\`mermaid), may start
with front matter between \`---\` lines, and may carry \`%%\` comments. The first meaningful line
is the header, and it decides what the block becomes.

| Header | Where it goes | What it becomes |
| --- | --- | --- |
| \`flowchart LR\` / \`TD\` / ... | pasted on the canvas, the Import modal, \`importText\` (agents) | the same as the Flows import: process steps with their shapes, subgraph panels, connections |
| \`sequenceDiagram\` | pasted on the canvas, the Import modal, \`importText\` (agents) | participants, connections with their sync/async interaction, and one recorded flow (named by \`title\`) |
| \`flowchart LR\` / \`TD\` / \`TB\` / \`RL\` / \`BT\` | the Flows panel's import | process steps; subgraphs become panels; edges become connections |
| \`sequenceDiagram\` | the Flows panel's import | a recorded flow between the participants |
| \`swimlane-beta\`, \`flowchart\`, \`graph\` | pasted on a guided journey | lanes (top-level subgraphs), steps, decisions, ends |
| \`journey\` | pasted on a guided journey | steps in order, the lane is the first actor |

## Flowchart

- Node shapes (Flows import): \`[text]\` rectangle, \`(text)\` rounded, \`([text])\` stadium,
  \`((text))\` start, \`{text}\` diamond, \`{{text}}\` hexagon, \`[(text)]\` cylinder, \`[[text]]\`
  subroutine, \`/text/\` parallelogram.
- On a guided journey: \`{}\` / \`{{}}\` decision, \`[()]\` data, \`[[]]\` subprocess, a start shape
  with no incoming edge is the entry and one with no outgoing edge an end.
- Edges: \`-->\`, \`==>\`, \`-.->\`, with \`|label|\` or \`-- label -->\`; the guided paste also reads
  \`---\`, chains and \`&\` groups.
- A \`subgraph id [Label]\` ... \`end\` becomes a panel; a direction inside a subgraph is ignored.
- \`classDef\`, \`class\`, \`style\`, \`linkStyle\`, \`click\` are ignored.

\`\`\`mermaid
flowchart LR
  start([Order placed]) --> check{In stock?}
  check -- Yes --> ship[Ship order]
  check -- No --> back[Back-order]
  ship --> done([Done])
\`\`\`

## Sequence

\`\`\`mermaid
sequenceDiagram
  participant User
  participant API
  User->>API: login(username, password)
  API-->>User: session token
\`\`\`

## Export

Serializing a diagram writes Markdown with one \`sequenceDiagram\` block per recorded flow, under
a \`## <flow name>\` heading — the same text as the Mermaid export.

## Problems

Validation returns problems with a stable code (\`MMD_*\`), a line when known, and a hint. Fix the
errors and validate again; warnings describe what was ignored.

## Limits

- Only the headers above are read; \`classDiagram\`, \`erDiagram\`, \`pie\` and the rest are refused
  (\`MMD_UNKNOWN_HEADER\`).
- A \`flowchart\` needs an explicit direction for the Flows import (\`flowchart LR\`); \`graph\` is read
  only by the guided journey paste.
- Styling never carries over; Structura draws with its own theme and layout.
- Through the canvas paste, the Import modal and \`importText\`, only \`flowchart\` and
  \`sequenceDiagram\` are drawn, and the diagram keeps its own reading
  direction (a \`TD\` header does not turn the diagram); dotted and thick edges become plain
  connections with their label.
`;
