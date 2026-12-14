# Proposal

## Why

An agent can now draw in Structura (ADR-0016), but drawing the saga from a real brief (a video on
orchestration and choreography) showed the result falls short of the product's promise of
_good-looking, meaningful_ architecture diagrams:

- C4 views come out as generic boxes, even when the technology is "AWS Lambda" or "DynamoDB". Only
  `architecture-beta` reaches the catalog icons.
- Panels carry no meaning. Structura models a boundary's type (`quantum`, `system`, `network`) and
  draws each with its own outline and legend entry, but no import sets it, and there is no DDD
  bounded context.
- Value streams and processes become plain flowcharts. The guided kind already lays the same
  Mermaid out as lanes and phases, but agents cannot reach it.
- An organisation's own systems have no icon, and an agent cannot add one.

ADR-0017 records the decisions; this change builds them.

## What Changes

- **C: Catalog first.** The Mermaid C4 reader maps an element whose technology or `$sprite` names a
  catalog service onto that service (AWS, GCP, Azure, Kubernetes), keeping its name, technology and
  description. The skill assumes AWS when the user names no cloud. The catalog gains the services
  the evals missed, such as GCP Pub/Sub, where an official icon exists; otherwise an alias maps
  them to the closest category.
- **A: Guided targets.** `structura_render` takes `kind: "guided"`. The bridge creates a guided
  diagram and hands the text (`swimlane-beta`, `journey`, a flowchart with lane subgraphs and
  `%% phases:`) to the kind's own text capture, as the guided paste does. The skill draws value
  streams and processes this way.
- **B: Meaningful panels.** `boundaryType` joins the plugin import vocabulary (API 1.27). A new
  boundary type, `bounded-context`, gets its own outline and legend entry. Mermaid sets the type
  from C4 `Boundary(alias, label, type)` and from an `architecture-beta` group icon
  (`quantum`, `bounded-context`, `system`, `network`). The skill gains two views: **Context Map**
  (bounded contexts and their upstream/downstream relations) and **Quanta** (deployable quanta,
  each with its data, and the sync/async links between them).
- **D: Agent icons.** A new tool, `structura_add_icon(name, svg)`, and bridge method `icons.add`
  sanitize the SVG and add it to the local icon library under that name, add-only. Mermaid
  references it as `icon:<name>`.

## Non-Goals

- Editing or deleting existing elements or icons from an agent.
- New diagram kinds (Value Stream as its own kind, Context Map as a kind). The views above are
  drawn with existing kinds and panels.
- Remote icon URLs: an agent sends the SVG markup itself; nothing is fetched.
- CALM.

## Capabilities

### Modified Capabilities

- `language-contributions`: the C4 catalog mapping, boundary types in the vocabulary and in
  Mermaid, `icon:<name>`.
- `agent-bridge`: render into a kind, `icons.add`, the skill's new views.

## Impact

- `src/features/languages/mermaid/` (`c4.ts`, `architecture.ts`, `catalog.ts`, `guide.ts`).
- `src/features/plugins/plugin.types.ts` (API 1.27, `boundaryType`), `import-graph.ts`,
  `generated-graph.slice.ts`.
- `src/features/diagram/model/boundary-type.ts`, `boundary.ts`, `utils/legend.ts`, the boundary
  inspector and i18n (en, pt-BR).
- `src/features/agent-bridge/` (`protocol.ts`, `handlers.ts`), `mcp/src/` (`tools.ts`,
  `protocol.ts`).
- `src/features/elements/packs/gcp/pack.json` (and other packs if gaps show).
- `mcp/skills/structura-architect/` (`SKILL.md`, `references/views.md`, evals).
- Docs: ADR-0017, `docs/guides/ai-agents.md`, `docs/architecture/extension-points.md`, CHANGELOG.
