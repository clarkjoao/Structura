# ADR-0015 — Text languages are contributions: the host knows no architecture language

**Status:** Proposed

## Context

Structura is meant to become the place where an architect sees and refines what an AI agent
drew, not only a canvas where boxes are dragged by hand. Agents write text well. They write
diagrams badly when they have to place pixels. The practical path is an intermediate text
language: the agent writes it, Structura validates it, lays it out with its single layout engine
(AGENTS.md, `features/canvas/layout`) and shows it.

Three languages are in play, each with a different status:

- **opscr** — the maintainer's architecture-as-code (YAML manifests: Product, Domain,
  BoundedContext, Application, Database, Queue…). It cannot be made public yet. It already lives
  in `plugins/structura-plugin-opscr`, and `opscr-out-of-host.guard.test.ts` keeps `src/` from
  importing it.
- **Mermaid** — public, and the language agents write most fluently. It is spread through the
  core today: the flow export (`diagram/utils/flow-mermaid.ts`), `lib/export-service/export-mermaid.ts`,
  `MermaidImportDialog`, and the guided kind's paste and "Copy as…"
  (`diagram-kinds/guided/guided.mermaid.parse.ts` / `.serialize.ts`).
- **FINOS CALM** — a public JSON schema for architecture as code (nodes, relationships,
  interfaces, flows, controls, patterns). Not supported today.

Each one fits some views better than the others. opscr and CALM describe solution and
deployment structure; Mermaid describes processes, journeys, swimlanes and sequences. A large
organisation wants all of these views of one solution, not one diagram type.

What exists for plugins today is not enough for an agent:

- `ImporterContribution` turns a file into components and connections once. It has no
  validation an agent can loop on, no way back to text, and no description of the language.
- `ExporterContribution` is the opposite direction, also one-shot.
- The opscr plugin built its own text pane, validation, chat context and skill bundling
  (`scripts/build-skill.mjs`) on top of private plumbing, because there was no contract for it.

An agent-facing surface (a Structura skill, and later an MCP server) needs to ask, for any
language: what is it, how do I write it, is this text valid, show it. If that surface names
opscr, the private language leaks into public code. If it names only Mermaid, every other
language is second class.

## Decision

**The host knows no architecture text language. A language is a contribution, registered
through one contract that built-in and plugin languages share.**

1. **One contract, `LanguageContribution`.** A language declares:
   - `id`, `label`, file extensions, and an optional content sniffer;
   - `validate(text)` → problems, each with a stable code, a line and column, a severity and a
     fix hint, so an agent can correct its own output in a loop;
   - `parse(text, ctx)` → the neutral content the host already accepts from importers
     (components, connections, and flows where the language has them), plus warnings;
   - optionally `serialize(diagram)` → text, for the way back;
   - `guide` → a Markdown description of the language for agents (syntax, the elements it maps
     to, examples), and optionally the diagram kinds and Mermaid-style variants it feeds.

   The contract only adds what an agent needs on top of `ImporterContribution` /
   `ExporterContribution`. A language may also register as an importer and exporter; the host
   offers it in those menus from the same contribution.

2. **One registry, built-ins included.** Built-in languages register through the same registry
   and contract plugins use, as built-in diagram kinds do (ADR-0014). Mermaid becomes a built-in
   language, wrapping its existing parsers and serializers without changing behaviour. Surfaces
   that *recognise* or *offer* a language (text detection, the import and export menus) ask the
   registry instead of a hardcoded format list. Two Mermaid uses are not interchange and stay
   where they are:
   - `Flow.mermaid` is model data (a flow's stored sequence text, written by the flows slice).
     The model keeps `stepsToMermaid` / `parseMermaidToSteps`; the domain layer does not depend on
     a registry.
   - The guided kind reads a swimlane into lanes, steps and decisions, which is the kind's own
     vocabulary. It keeps its reader and its "Copy as" formats, and asks the registry only to
     recognise the text.

3. **Placement stays the host's.** `parse` returns the importer vocabulary, which the host
   inserts through the plugin import path. A language never runs a layout engine of its own: a
   plugin language places through `api.layout.place` (the single layout engine), as the opscr
   importer does today.

4. **Private and optional languages live in plugins.** opscr stays in its plugin and adopts the
   contract. CALM is born as a plugin (`structura-plugin-calm`). The opscr guard becomes a
   general one: `src/` imports no language plugin.

5. **Agent surfaces are language-agnostic.** The Structura skill and the MCP server list
   languages from the registry and read each language's `guide` from its contribution. They
   never name a language. A build without the opscr plugin exposes no trace of opscr to an agent.

## Consequences

- (+) The private language stays private: public code, the skill and the MCP only see what the
  installed plugins register.
- (+) Adding a language is a plugin against a published contract. CALM is the first one written
  that way, and the test that the contract is right.
- (+) An agent gets the same validate → fix loop for every language, with codes and hints
  instead of free-text errors.
- (+) Mermaid behaves exactly as before, but recognition and the import/export menus stop
  depending on its modules directly.
- (−) Mermaid can never leave the core entirely while `Flow.mermaid` is model data. Moving the
  *interchange* to a plugin later is a packaging change; moving the flow text is a model change
  with its own migration.
- (−) One more registry and one more plugin API capability to version. The API moves to 1.23.0
  (additive).
- (−) Wrapping Mermaid behind the contract touches working code (the guided kind's paste and
  copy, the flow export, the import dialog). Each move must keep its existing tests green
  unchanged.
- (−) `validate` with stable codes is a commitment: codes become part of what agents rely on,
  and renaming one is a breaking change for that language.
- (−) The importer vocabulary is narrower than Mermaid: it has no flow-node shapes, and diagram
  snapshots carry no flows. Built-in Mermaid therefore started with `detect`, `validate` and
  `guide`; API 1.24 added flowchart shapes to the vocabulary and with them Mermaid's `parse`
  (change `language-flow-shapes`). `serialize`, and sequence diagrams through `parse`, wait for
  flows in snapshots and import results.
- (−) The `parse` result is the importer vocabulary. Concepts a language has and Structura does
  not (CALM controls, opscr Kinds the view does not draw) come back as warnings, and are not
  modelled. Modelling them is the Model Index's job (ADR-0004), not this contract's.

## Alternatives considered

- **Keep extending importers and exporters.** Add `validate` and `guide` to
  `ImporterContribution`. Rejected: an importer is a one-shot file action in a menu, and the
  agent-facing surface would still have to treat "the thing that can be validated" and "the
  thing in the import menu" as separate concepts.
- **Move Mermaid out to a plugin now.** Rejected for now: it is public, carries no
  confidentiality risk, and is wired into the guided kind and the flow export. The contract
  removes the coupling first; the move can follow when there is a reason.
- **One canonical intermediate language** (pick opscr, or CALM, as the internal format and
  convert everything to it). Rejected: opscr cannot be public, CALM does not describe journeys
  or blueprints, and the model already has a neutral form (components, connections, flows).
- **Let the MCP server know each language directly.** Rejected: it would ship opscr knowledge in
  public code, and every new language would need an MCP release.
