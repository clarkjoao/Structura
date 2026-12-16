# Changelog

All notable changes to Structura are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Entries before 0.2.0 were reconstructed from the git tags and merged pull
requests; see [Earlier tags](#earlier-tags).

## [Unreleased]

### Changed

- **Easier to start with the AI chat and a new diagram.** The new-diagram dialog picks the kind from a
  list with its description below, not four large cards. A connection starts from a provider grouped
  by where it runs (cloud, this computer, other); its name is optional and defaults to “provider ·
  model”. “Review what agents draw” is on by default, so what an agent draws waits for Keep or
  Discard until you turn it off. The empty chat explains how to use it, and the input says what to
  ask.

### Added

- **`@structura/view`, the read-only canvas as a library** (`packages/structura-view`, not yet published;
  [ADR-0020](docs/adr/0020-one-viewmode-a-view-library.md)) — pass a Structura diagram (JSON) to
  `StructuraView` (React) or `mount` (plain JavaScript) and get the picture the app, `/viewer` and the
  VS Code preview draw: it is the same `ViewerCanvas`, not a copy. It draws inside a Shadow DOM with its own
  CSS, its own i18n (`en`, `pt-BR`), its own theme and per-instance state, and never reads the host's
  router, storage or language. `validateDiagram` lets a host check a payload before sending it, and
  `onError` reports a diagram that cannot be drawn. A guard test (`viewer-isolation.guard.test.ts`) fails
  if the viewer or the library entry reaches collaboration, persistence, plugins, languages, Monaco, the
  router, the app's i18n or the workspace store; `npm run test:view` drives the built package in a browser,
  and `npm run test:coverage` holds the new code to 90%.

- **A plugin API guide for authors** (`docs/guides/plugin-api.md`) — where the contract lives and how to
  copy it, how versions and `apiVersion` ranges work, what every API version from 1.1 to 1.28 added, and
  what **1.28.0** means for you: a panel can name its own `domain` (in imports and snapshots), nothing
  existing changes, and the two ways to support older hosts.

- **`structura-embed`, a typed client for the embeds** (`packages/structura-embed`, not yet published) —
  `createEditor` drives the editable embed's host API (validate, render, list, get, export, screenshot as a
  PNG blob, add icons) plus `apply` and a subscription to every edit; `createViewer` loads a diagram into
  the viewer. It trusts the one origin of its URL, rejects with `HostError` (`forbidden`, …), and a
  timeout says when the embed's build does not list the page's origin. The host API's types are the app's
  own file, copied and checked by a test.

- **Screenshots from the editable embed** (ADR-0018) — a page granted the `screenshot` scope can call
  `diagrams.screenshot` on `embed-editor.html` and get a PNG of the whole diagram, whatever its pan and
  zoom (it was `unsupported`). The embed's canvas registers the same capture hooks the workspace does.

- **Value stream and context map kinds** (ADR-0014) — two built-in diagram kinds. *Value stream*: steps in
  a line with cycle time, wait time and % complete & accurate per step (edited in the inspector or
  written as `Step | CT 2h | WT 1d | C&A 95%`), a band above adding up the lead time, the value-added
  time and the flow efficiency. *Context map*: bounded contexts and relationships labelled with DDD
  patterns (`Orders -> Billing : Customer/Supplier`, English or Portuguese, or ACL/OHS/PL…), arranged
  upstream to downstream, with a quiet marker on a relationship that names no pattern. Agents draw
  them with `kind: "value-stream"` / `"context-map"`. A kind edit can now set a panel's boundary type and domain.

- **An ArchiMate plugin** (`plugins/structura-plugin-archimate`). ArchiMate has a standard file format — the
  Open Group *Model Exchange File Format* (XML, namespace `…/archimate/3.0/`), which Archi and other tools
  import and export — so it is a plugin of its own, not a CALM lens (CALM's EA layers are a CALM Hub lens,
  and CALM has no ArchiMate marker in its JSON). It adds the ArchiMate 3.2 element types as a catalog family,
  a category per layer (Strategy, Business, Application, Technology, Physical, Motivation, Implementation and
  migration), and a language: import an exchange file (the first view, or every element when there is none),
  export a diagram as one (elements, relationships, one view), coded `ARCHIMATE_*` problems with lines, and a
  guide for agents. It checks well-formed XML and what it can draw, not the XSD nor the relationship rules.
  A pane beside the canvas (as CALM's) shows and edits the XML it reads, with settings for which view and
  which layers are drawn.
- **Import in the editor, and a CALM pane.** The editor's `⋯` menu now has *Import* (the modal was mounted
  but nothing opened it): JSON, Mermaid (hints list state, class and block too) and the formats plugins add,
  CALM among them. The CALM plugin gains a document pane beside the canvas, as opscr's: the diagram as CALM
  JSON with problems on their lines, *Reload from diagram* and *Apply to diagram* (one undo step); a diagram drawn from an import shows that
  JSON as written (the plugin remembers the last import), not the lossy export. A *Context* control reads the JSON as a C4
  view — Full, Context (C1), Container (C2), Component (C3), with a scope picker — without changing it; the
  export now writes a system panel as `system` so a view survives a drawing.
- **A CALM plugin** (`plugins/structura-plugin-calm`) — FINOS CALM architectures as a text language: import
  (nodes by `node-type`, `connects` / `interacts` as connections with their protocol, `deployed-in` /
  `composed-of` as nested panels, flows as recorded flows), export a diagram as CALM JSON, coded
  `CALM_*` problems with lines, and a guide for agents. Checked against the FINOS getting-started
  example and in a real tab. Controls, interfaces and `options` are not drawn.

- **Mermaid `stateDiagram`, `classDiagram` and `block-beta`** (ADR-0015) — three more headers are read,
  validated (`MMD_STATE_*`, `MMD_CLASS_*`, `MMD_BLOCK_*`) and documented in the agent guide. A state
  diagram becomes rounded steps with `[*]` start/end, choice/fork/join and composite states as
  panels; a class diagram becomes containers listing their members, namespaces as panels and
  relationships (extends, implements, composes, aggregates, depends on) as labelled connections;
  a block diagram becomes steps in their shape, nested blocks as panels and arrows. Notes, styling,
  concurrent state regions and the block cell grid are not kept (Structura arranges the diagram).

- **The model list waits for the key** (ADR-0019) — in the connection form the models of an
  account are asked only after the key is pasted (a local server needs none); until then the picker
  says so and a typed id still works.
- **The team proxy contract, v1 and v2** — `docs/guides/ai-agents.md` writes down what the proxy
  speaks today and what it must speak (tools, images, streamed tool calls, capabilities) for the chat
  to retire the "simple edits only" path for it; `docs/concepts/ai-integration.md` covers connections.
- **Recipes for your own agent** — `docs/guides/ai-agents.md` shows OpenCode (the `mcp add` command
  and the config it writes) and the same shape for other MCP clients, plus OpenRouter and Ollama
  notes for the chat; a test in `mcp/` keeps the documented command, config, tools and variables in
  step with the server.
- **The agent stays connected across reloads** (ADR-0016 amendment) — the tab keeps its pairing
  for its session, so a refresh or the dev server's hot reload reconnects, and a dropped
  connection is retried. Disconnecting from the chip forgets it.
- **Guided journeys route edges across lanes** (ADR-0013 amendment) — an edge into a later lane
  leaves the step from the bottom, an edge back into an earlier lane (a compensation, a return)
  from the top, on a new back handle of the flowchart shapes, and both arrive on the step's input.
  They take one corner, an L, up or down to the input's height. A decision's "yes" and "no" no
  longer share one handle, edges converging on a step meet on one line instead of running side by
  side, and compensations no longer cross the path they undo. A journey drawn before is redone once
  when opened.
- **One host API for the chat, agents and embeds** (ADR-0018) — the operations an AI agent uses
  (languages, diagrams, icons) are now one typed contract with session scopes and its own version,
  served in-process, over the agent bridge and over `postMessage` in the editable embed, which lists
  the origins and scopes that may call it (closed by default). What an agent draws can be left as a
  **proposal** with Keep and Discard, and a setting, _Review what agents draw_, makes every render
  one. The **chat is an agent now**: with an Anthropic or OpenAI model (or a custom endpoint that
  takes tool calls) it runs the `structura-architect` skill, draws with the same tools as an external
  agent, shows each step, looks at its own screenshot, and can be stopped; its drawings are always
  proposals. The team proxy, which has no tools, keeps the single-shot chat.
- **Connections are set up from presets** (ADR-0019) — OpenRouter, OpenAI, Anthropic, Ollama, LM
  Studio and any OpenAI-compatible endpoint, with models listed from the endpoint and tool/image
  support read from what it reports (OpenRouter, Ollama) or a curated table; **Test connection**
  checks the endpoint, the key and one tool call and says what to change. A connection that cannot
  use tools shows that the chat is limited, and why. The model presets list the Claude 5 family
  and GPT-5. **Fixed:** the older single-shot Anthropic provider never sent
  `anthropic-dangerous-direct-browser-access`, so the browser refused it. An OpenAI Responses
  adapter exists but is off until it is checked against the live API.
- **A domain is a field of a boundary** (plugin API 1.28.0, ADR-0017 amendment) — a panel names the
  domain it belongs to (`domain`), which colours it and lists in the legend without nesting it in a
  panel. C4 `Boundary(id, "Sales", "domain")` draws no panel and gives its contexts that domain, so
  a context map keeps a flat layout: a domain panel around some contexts pushed the others into a
  column beyond it. The boundary panel in the element inspector has a Domain field; a blank one
  keeps the old rule (the group the boundary sits in).
- **Typed, catalog-first diagrams from agents** (ADR-0017, plugin API 1.27.0) — a C4 element whose
  technology or `$sprite` names a cloud service ("AWS Lambda", "Amazon RDS", "Google Pub/Sub") is
  drawn as that service with its icon. Panels carry their meaning from text: a new **bounded
  context** boundary type joins quantum, system and network, set by C4 `Boundary(…, "bounded
  context")` or an `architecture-beta` group's icon (`group pay(quantum)[Payments]`), and plugins
  set `boundaryType` on imported panels. Agents render value streams and processes as **guided
  journeys** (`kind: "guided"`, lanes and phases) and add their own SVG icons to the library
  (`structura_add_icon`, sanitized, add-only), referenced as `icon:<name>`. The GCP catalog gains
  Pub/Sub, Cloud Functions, Firestore, Memorystore and Workflows. The `structura-architect` skill
  assumes AWS when no cloud is named and adds a DDD context map and a quanta view.
- **AI agents draw in Structura** (ADR-0016) — `mcp/` is an MCP server (`structura-mcp`) that lets
  Claude Code, Cursor or any MCP client list languages, read their guides, validate text, render
  it into a new or existing diagram (laid out, one undo step), read and export diagrams, and take a
  screenshot to check the result. It is a loopback bridge to the tab you open with its pairing
  link; an "An AI agent is connected" chip shows while it is, with a disconnect button. Agents add
  and read; they cannot delete. See `docs/guides/ai-agents.md`.
- **Text languages as contributions** (ADR-0015, plugin API 1.23.0) — one contract for the text
  languages Structura reads: recognition, validation with stable codes, lines and fix hints,
  optional import and export, and a guide written for AI agents. Mermaid is registered as a
  built-in language (its import and export work as before; the Flows import dialog now shows its
  errors in Portuguese too). Plugins add languages with `api.registerLanguage` (capability
  `languages:register`), and the host offers them in the import and export menus. The opscr plugin
  registers opscr this way, with opscr's diagnostics as `OPSCR_*` problems and the
  opscr-architect skill as its guide.
- **More Mermaid diagrams** — `architecture-beta` (groups as nested panels, services as AWS / GCP /
  Azure / Kubernetes catalog elements by icon, e.g. `logos:aws-lambda`), C4 (`C4Context` …
  `C4Deployment`: people, systems, containers and components with their technology, boundaries
  as panels, relationships with technology; `C4Dynamic` also as a flow) and `erDiagram` (tables
  with typed columns and keys) are drawn when pasted, imported or sent by an agent. Plugin API
  1.26.0 adds table columns and connection technology to the import vocabulary.
- **Mermaid everywhere** — paste a Mermaid flowchart or sequence diagram on the canvas (Ctrl+V)
  and it is drawn, selected and laid out; the Import modal has a Mermaid format (paste text or
  pick a `.mmd` file) that adds it to the open diagram, or creates a diagram from the dashboard.
  A sequence diagram brings its participants, sync/async connections and a recorded flow.
- **Flows in the plugin API** (1.25.0) — `DiagramSnapshot.flows` (steps in reading order),
  `interaction` and `kind` on connection snapshots, and `ImportResult.flows` over keyed
  connections, created in the same undo step. The Mermaid language now serializes a diagram's
  flows exactly as the Mermaid export does.
- **Flowchart shapes in the plugin import vocabulary** (plugin API 1.24.0) — an imported
  `process-node` keeps its `flowShape` (decision, start, store…; an unknown one is a rectangle).
  With it, the built-in Mermaid language parses flowcharts: process steps with their shapes,
  subgraph panels and labelled connections, through the same parser as the Flows import.

- **Data flow of a connection** — the arrowhead is its own setting, apart from which elements the
  connection joins: "Data flow" (to the target, to the source, both) in the connection panels and
  a flow glyph with "Turn the arrow" on each row of a node's Connections tab. The handles, route and
  layout stay as drawn, so a consumer that reads from Kafka can point at the consumer without
  moving the edge. Swapping a connection's ends now keeps each arrowhead on its node, and the
  edge toolbar shows (and sets) the same arrowheads. Fixed: the toolbar's filled arrow was stored
  as an open one. The edge toolbar also stays in view: on an edge too long to fit the screen it
  sits on the middle of the stretch that is visible, instead of at the edge's off-screen middle, and every floating toolbar now keeps clear of the
  inspector and chat panel drawn over the right of the canvas.
- **Side panels in the viewer** — shared links and `/viewer` get the editor's panel rail with the
  Inspector: click an element, a connection or the pane to read its panel (name, description,
  technology, connections, links), with "go to" and "Back to …". The panels are the editor's, in a
  read-only mode: values are text and nothing writes. Embeds and the editor's scene preview keep
  their bare canvas. The rail also has the Flows list (one docked panel at a time): pick a flow to read it, with the
  reading rail on the left as before. The flow invite over the canvas is gone: the Flows list is
  the way to start a reading. Deploy and Kubernetes fields are not shown to readers yet.
- **Canvas selection and panels** — "go to" from the inspector's Connections tab keeps a trail and
  the inspector offers "Back to …" (`Alt+←`); connections can be multi-selected (Shift/Cmd/Ctrl
  click), edited together in one panel and deleted as one step; Cmd/Ctrl+A cycles all → only
  nodes → only connections; duplicating a group places the copy beside the original, not on it;
  the inspector, flows panel and plugin document panes now open one at a time (the chat stays
  independent). Plugin API 1.22: `canvas.getSelection()` also returns `connectionIds`.
- **Plugin API 1.13** — a plugin can keep several diagrams in sync: `createDiagram`, `applyChanges`
  with `{ diagramId }` (undo stays per diagram) and `linkedDiagramId` on components, so one diagram
  can open another.

Highlights merged since 0.2.0 (see the linked pull requests for details):

- Plugin system UI (#121), first-party LeanIX plugin (#128), plugins
  pre-installed at build time with `npm run build:plugins` (#129) and an
  example React UI plugin (#123, #126).
- draw.io export improvements, including panel and swimlane styling (#130,
  #137).
- AI assistant rebuilt on assistant-ui (#185), an intermediate
  representation for generated diagrams (#154), stop-reason and truncation
  handling (#194).
- Auto layout work (#184, #224) and the element registry for every node type
  (#227).
- Flow editing, reading and playback improvements (#195, #207), flow canonical
  naming (#237).
- Canvas performance: node pipeline and virtualization (#218, #219).
- Collaboration relay moved to per-entity patches (#199).
- Two-phase diagram writes to the connected folder (#232).
- Workspace header and sidebar (#236), bulk export of diagrams, folders or
  the whole workspace (#243).
- Read-only viewer parity with the editor (#231, #234, #239, #245).
- An experimental walkthrough module behind `VITE_ENABLE_WALKTHROUGHS` (#238).
- GitHub Pages deployment workflow (#196).
- Repository standards: README with screenshots and a demo recording,
  `docs/features.md`, `docs/guides/embedding.md`, `.editorconfig`,
  `CODEOWNERS` and `scripts/capture-media.mjs` to regenerate the media.

### Changed

- **VSCode extension 0.4.0**: the preview draws only YAML that opscr validates
  without errors — changes typed, saved or written to disk by other tools
  (Claude Code, git) — keeping the last valid picture and saying why in the
  status bar meanwhile. The diagram stays a read-only view in VSCode. Ctrl/Cmd+F
  finds elements in the preview, Ctrl/Cmd+Shift+L re-lays it out, and an update
  zooms to what it changed.
  Clicking an element opens the YAML that writes it, the element under the
  cursor is lit in the preview, and a listed problem opens its line.
- **Plugin API 1.12.0**: importers and batched changes keep `text` components
  (their text is `name`) and give a panel its `panelKind` (`vpc`, subnets,
  availability zone, auto scaling group, EKS / ECS cluster, swimlane).
  **opscr plugin 0.14.0**: a folder imported from draw.io (`opscr.visual.json`)
  is drawn with its boundaries as panels (VPC, subnets, AZ…), its services with
  no opscr Kind as catalog components (CloudFront, CloudWatch, X-Ray…), titles
  and notes as text, and the chains its edges went through; moving or deleting
  them writes the visual file, never the YAML. An empty bound folder offers
  **Import .drawio…** (opscr's import, in the browser), with a list of what the
  import assumed. The VSCode preview draws the same layer. The AWS catalog gains
  Internet Gateway, NAT Gateway and Elastic IP Address (also exported to draw.io).
- **Plugin API 1.11.0**: `api.canvas` (the canvas selection, and `highlight()`
  to light elements and bring them into view), and `CodeEditor` `path` (a model
  per file, with its own undo history), `revealLine`, `onCursorLine` and
  `original` (a comparison; `onCursorLine` reports clicks and arrow keys, not
  typing). **opscr plugin 0.13.0**: selecting an element on the canvas opens the
  YAML that writes it (dragging it does not) and the element under the cursor is
  lit on the canvas; the pane lists what does not carry between the YAML and the
  diagram; a conflict can be compared with the folder's version; an empty
  folder offers a first manifest.
- **Embed**: `embed-editor.html`, Structura's canvas on an in-memory diagram,
  driven over `postMessage` like a remote plugin API (not used by the extension).
- **opscr plugin**: the document pane's orchestration is now a UI-free
  `OpscrEngine` (`src/engine/`), which other hosts can run too (the VSCode
  extension, a read-only preview, does not).
- Fixed: an element dragged out of its panel, or into another one (a sibling, a
  nested panel), now lands in the panel under it; children were clamped to their
  panel before.
- Fixed: the element and pattern pickers were drawn under the chat panel.
- **opscr plugin**: picking another cloud service or technology for a bound
  element sets its `spec.provider` (or is reverted when the Kind has no such
  provider).
- **opscr plugin**: moving an element into another panel, or out of every panel,
  on a bound diagram updates its `belongsTo`.
- **Plugin API 1.10.0**: component snapshots carry `cloudServiceId` and
  `technology`. The opscr pane lists canvas elements that are not in the YAML
  with a suggested Kind and provider, and adds them (manifest, `belongsTo`,
  edges) without redrawing them.
- **Plugin API 1.9.0**: `PluginFolder.stats()` (last-modified time and size).
  The opscr pane follows changes made to the bound folder outside Structura:
  clean files reload, unsaved edits are never overwritten (a conflict offers
  both versions), and a changed layout sidecar moves the canvas.
- Fixed: Space typed in a plugin code editor was swallowed by the canvas.
- **Plugin API 1.8.0**: chat contexts can present the chat (title, subtitle,
  suggestions) and notify the host when they start or stop applying. The opscr
  chat introduces itself as "opscr · <folder>" with opscr suggestions. Additive.
- **Plugin API 1.7.0**: a plugin chat reply can return a `preview`: the host
  shows its elements as pending (highlight, Keep / Discard), focuses the canvas
  on them, and asks the plugin to undo the reply on Discard. The opscr chat uses
  it: Discard restores the manifests unless they changed since. Additive.
- **Plugin API 1.6.0**: `llm:context` capability and `api.registerChatContext`:
  a plugin can answer the chat for the diagrams it owns, with its own system
  prompt, reply handling and validation retries. Additive.
- **opscr plugin**: on a bound diagram whose folder is open, the chat edits the
  YAML with the opscr-architect skill as context, validated by opscr.
- **Plugin API 1.5.0**: `api.ui.CodeEditor` takes a `rename` handler, so F2
  ("Rename symbol") in a plugin's editor is answered by the plugin. Additive.
- **opscr plugin**: canvas edits patch the bound YAML (rename, description,
  delete, connections, undo/redo), the arrangement is kept in an
  `opscr.layout.json` sidecar shared with the VSCode preview, and F2 renames an
  element across every file while it keeps its place on the canvas.
- **Plugin API 1.4.0**: a `document-pane` slot docked beside the canvas, the
  host code editor as `api.ui.CodeEditor`, folder access (`files:folder`,
  `api.files`) remembered per binding, and `api.applyChanges` for several
  diagram changes as one undo step. Additive.
- **Plugin API 1.3.0**: importer results can nest components (`parentKey`, to a
  new or an existing component), create panels and catalog components (AWS,
  GCP, Azure, OSS…) with `cloudServiceId` and `technology`. Plugin imports now
  commit through the same path as generated diagrams, so they also land in an
  open diagram version. Additive: 1.2 importers behave as before.
- **`ServiceCatalog` → `Services`** (`PERSIST_SCHEMA_VERSION` 13 → 14).
  Canonical product name is **Services** / **Serviços**. Persist field
  `serviceCatalog` → `services` (still migrates legacy `serviceRegistry`);
  FS manifests dual-read `serviceCatalog`; route `/services` with redirect
  from `/catalog`; i18n namespace `services.*`; hooks `useServices` /
  `useServiceActions`; plugin slot `services-import` (legacy
  `service-registry-import` accepted). draw.io XML attrs
  (`registryService`, `registryId`, `c4RegistryBadge`) unchanged for
  round-trip compatibility.
- **`Scene` → `Version`** (`PERSIST_SCHEMA_VERSION` 14 → 15). Product name
  **Version** / **Versão** for AS-IS/TO-BE diffs. Persist fields
  `scenes` / `activeSceneId` / `compareSceneId` → `versions` /
  `activeVersionId` / `compareVersionId`; diagram JSON dual-read via
  `normalizeDiagramVersionFields`; i18n namespace `versions.*`.
  `FlowReadingScene` (Flow UI) unchanged.

### Removed

- **BREAKING (experimental, off by default):** the walkthrough module and its
  `VITE_ENABLE_WALKTHROUGHS` flag, together with the `/workflows` routes, the nav
  entry and the guided "Present by phase" button. `.walkthrough.json` files in
  connected folders are still skipped by the workspace scan.
- **Deprecated `Journey*` aliases removed.** The following aliases
  (kept for one release after the rename) have been removed:
  `Journey`, `JourneyStep`, `JourneyCard`, `CreateJourneyModal`,
  `JourneyEditorCanvas`, `JourneyCompletedOverlay`, `JourneyPlayerBar`,
  `JourneyPlayerProvider`, `useJourney`, `useJourneys`,
  `useJourneyById`, `useJourneySteps`, `useJourneyActions`,
  `useAllJourneys`, `useJourneysStore`, `useJourneyPlayer`,
  `useJourneysByDiagramId`. Use the canonical `Walkthrough*` names
  instead.
- **Deprecated `useRegistryActions` alias removed.** Use
  `useServiceActions` instead.
- The **Walkthroughs** feature. The cross-diagram narrative player,
  the `features/walkthroughs/` bounded context, the `/walkthroughs`
  and `/walkthroughs/:id/edit` routes, the `WalkthroughsInDiagramPanel`
  in the canvas, the `useWalkthroughPlayer` /
  `useWalkthroughGlobalPlayer` / `useWalkthroughCanvasHighlight` /
  `useWalkthroughViewportSync` hooks, the
  `journeysByComponentId` field on the C4 node descriptor, and the
  `structura-walkthroughs.json` companion file in the connected-folder
  sync are all gone. The `walkthroughs` and `nav.walkthroughs` /
  `nav.journeys` i18n namespaces are removed from both `en` and
  `pt-BR`. A pre-removal snapshot is tagged `pre-remove-walkthroughs`
  (commit `6b3d9a1`). The decision is recorded at
  `docs/decisions/2026-08-26-remove-walkthroughs.md`.
- Unused dependencies: `@assistant-ui/react-markdown`, `highlight.js`,
  `next-themes`, `rehype-highlight`, `remark-gfm` and `@playwright/test`.

### Fixed

- **The editable embed opens in a clean browser** — its in-memory storage is always empty, so the app
  fetched the demo workspace after the editor had opened its own diagram and the canvas crashed on a
  diagram that was gone. The embed build now turns the seeds off itself, whatever the environment.

- **The phase band is inside the full-diagram capture** — a PNG or SVG of a whole guided journey (and
  an agent's screenshot) cut the top of the phase band, which takes no layout room and so was not
  counted: the names lost their accents ("COMPENSAVEIS", "PIVO"). The kind overlay now counts in the
  frame, as it already did when fitting the view.

- **"Thinking…" instead of a skeleton** — while a reply has not started, its bubble says so in one
  line (localised) and the conversation stays on screen; before, the whole thread was swapped for an
  English-only "thinking..." bubble.

- **The chat box empties when you send** — the text stayed in the box until the whole reply had
  arrived (and came back if the send itself failed). On the "simple edits" path the streamed reply no
  longer shows the model's JSON: the text is cut where an envelope or a JSON code fence starts, and the
  bubble shows the sentence, or the working skeleton while there is none.

- **Edges leave their handle forward** — an element not yet measured (a diagram an agent just
  rendered, or a paste) was laid out 180px wide but drawn 200px, so every corridor ELK chose sat 20px
  inside the real node and the line overshot back behind it (the odd "Pedidos → Event bus" route in the
  quanta view). The default width is now the painted one, and a corridor closer than the exit stub ends
  the stub instead of overshooting.

- **Edge labels in full-diagram exports** — a PNG or SVG of the whole diagram taken while zoomed
  out drew the edge labels oversized (they kept the screen's counter-zoom), and far out drew none.
  They are now drawn at the diagram's own scale. An agent's screenshot no longer shows the
  selection a render left.

- **Mermaid flowchart import** — an edge whose target's name sits inside its source's
  (`start --> a`, `orders --> order`) was refused, and chains such as `a --> b --> c` lost every
  edge after the first, silently when the line began by declaring a node. Both are read now, with
  or without shapes and labels; a line that is only half read is reported instead of dropped.
- **PNG and SVG export of the whole diagram** — a diagram with panels inside panels (a VPC holding
  subnets) came out mis-framed or cut off, and the result depended on where you had scrolled. The
  export now frames every element by where it is actually drawn and renders the whole diagram at
  its natural size, whatever the view; exporting no longer moves the canvas. AI agents' screenshots
  use the same framing.
- **opscr plugin: a sync could draw on the wrong diagram.** Opening another
  diagram while the pane was projecting the YAML applied the changes to the one
  just opened. A sync now stops when its diagram is no longer the open one, and
  the pane reads a diagram's binding only after its pending writes.
- **opscr plugin: a canvas edit made during a sync could be undone.** An
  element deleted on the canvas while the pane projected the YAML was drawn
  back. The sync now writes such an edit into the YAML and projects again.
- **opscr plugin: a failed sync went unnoticed.** When a step of the pane's
  sync threw, the error only reached the console and the diagram silently
  stopped following the text. The pane now says so and offers to try again.
- **Canvas node selection could describe one node while another kept the
  focus ring.** `selectedNodeId` (element panel, quick-actions toolbar)
  and `selectedNodeIds` (dimming, React Flow's `selected` flag) are one
  selection in two fields, and several writers updated only one of them.
  Fixed at four levels:
  - `useCanvasSelectionStore` now enforces the invariant
    `selectedNodeId === null || selectedNodeIds.has(selectedNodeId)`, so
    the desynchronized state is structurally impossible regardless of the
    caller. This also fixes paste/duplicate leaving the panel on the node
    that was selected before the paste.
  - `onNodeContextMenu` wrote only `selectedNodeId` — right-clicking a
    node moved the panel and toolbar to it while the previously selected
    node kept the ring and stayed undimmed. It now writes both, preserving
    an existing multi-selection.
  - `useLocalNodes` now adopts the store's `selected` instead of keeping
    its React-Flow-local one, so selections that React Flow never saw
    (context menu, keyboard, search, URL focus) move the ring. The merge
    also moved from a layout effect into the render body, because in an
    effect it landed one render late and React Flow painted the previous
    selection.
  - Deselection (an empty selection reported by React Flow) now reaches
    the store instead of being dropped by a `length === 0` guard.
- **Ctrl/Cmd+click multi-selection was a no-op on the store.** React Flow
  already toggles the clicked node via `multiSelectionKeyCode`, and
  `onNodeClick` toggled it a second time, undoing it. The double toggle was
  invisible while the node array kept its own `selected`; it is now removed.
- **Connection highlight from the connections tab could outlive its
  selection.** Only `highlightedConnectionId` was cleared when the
  selection changed, orphaning `highlightedNodeIds` — which also suppresses
  dimming and keeps a node's active ring — with no UI left able to clear it.

## [0.2.0] - 2026-07-07

Also in this release: the plugin system (#72), rebuilt editable edges (#86)
and the design-system sync inputs (#87).

### Added

- `docs/grammar/`: canonical glossary of the Structura modeling language
  (`glossary.md` + `README.md`). The glossary is normative for naming;
  if a term is used differently in code, that's a bug.
- `openspec/changes/`: five OpenSpec changes documenting the renames
  below (`rename-process-node`,
  `rename-service-registry-to-service-catalog`,
  `rename-journey-to-walkthrough`,
  `rename-external-element-linked-diagram-id`,
  `unify-registry-service-id`).

### Changed

- **Naming — five renames under a single "language as documentation"
  initiative** (all five ship in this release; each OpenSpec change
  is independently revertable):
  - **ComponentType `"processos"` → `"process-node"`**
    (`PERSIST_SCHEMA_VERSION` 6 → 7). The Portuguese leftover
    violated `AGENTS.md` and collided with the existing `Flow`
    concept. Folder renamed (`canvas/nodes/FlowNode/` →
    `canvas/nodes/ProcessNode/`) via `git mv`; React Flow rfType
    `"flow-node"` is preserved as an internal discriminator.
  - **`ServiceRegistry` → `ServiceCatalog`** (schema 7 → 8). State
    field, hook (`useRegistryActions` → `useCatalogActions`),
    selector, page folder, and i18n keys (`nav.registry` →
    `nav.services`, etc.) all renamed. Deprecated aliases kept for
    one release. URL `/catalog` unchanged.
  - **`Journey` → `Walkthrough`** (schema 8 → 9). Bounded context
    (`features/journeys/` → `features/walkthroughs/`), page
    (`pages/journeys/` → `pages/walkthroughs/`), routes
    (`/journeys` → `/walkthroughs` with `<Navigate replace />`
    aliases kept for one release), Zustand store, public hooks,
    i18n namespace, and `Journey*` types all renamed. Persisted
    localStorage key `structura:journeys` →
    `structura:walkthroughs` with a forward-only migration module.
  - **`ExternalElementComponent.linkedDiagramId` →
    `referenceDiagramId`** (schema 9 → 10). The two fields shared
    the same name with different semantics (drill-down in
    `BaseComponent` vs cross-diagram reference in
    `ExternalElementComponent`); this removes the collision at
    the type level.
  - **`ModelExplorer` (page) → `Workspace`** (no schema bump).
    Folder and component renamed; URL `/model/:id` unchanged.

- **Frees the term `Journey` for future Customer Journey support**
  (UX concept, persona × touchpoint × emotion) now that the
  Structura feature has been renamed `Walkthrough`.

### Fixed

- **`Component.registryServiceId` unified with `serviceId`**
  (`PERSIST_SCHEMA_VERSION` 10 → 11). The two fields carried the
  same intent; the legacy `registryServiceId` was written by the
  custom-component template instancing path and read by
  `plugins/snapshots.ts`, but the `linkComponentToService` action
  only read `serviceId` — meaning Components created via template
  with a `registryServiceId` were silently not linked to the
  Service. The unification removes the duplicate write path and
  the bug is now structurally impossible.
- **Latent bug in `migrateServiceRegistryToServiceCatalog`**: the
  v7 → v8 migration had `delete record.serviceCatalog` instead
  of `delete record.serviceRegistry`, which would have left a
  stale `serviceRegistry` key on the persisted state after the
  first save following the migration. Fixed in passing during
  the schema v9 → v10 work.

### Migration notes for users

- **Workspace persisted data is forward-migrated automatically.**
  Each rename ships a forward-only migration that copies the
  legacy field / key, drops the old one, and is idempotent on
  re-read. No data loss.
- **URL bookmarks** for `/journeys` and `/journeys/:id/edit`
  continue to resolve via `<Navigate replace />` aliases for
  one release. Update them to `/walkthroughs` and
  `/walkthroughs/:id/edit` at your convenience.
- **Player URL state** (`?journeyId=...&selectedStepId=...`) is
  read with a forgiving fallback to the legacy keys. Update
  the writer to emit `walkthroughId` and `walkthroughStepId`.
- **External plugin authors** that read
  `component.registryServiceId` directly (without going through
  the `StructuraPlugin.*` API) must update to
  `component.serviceId`. The unified field is the only one that
  exists on `Component` from v11 onwards.

### Deprecated (kept for one release, will be removed in a future major)

- `FlowNodeComponent` / `FlowNodeData` / `isFlowNodeComponent` /
  `COMPONENT_TYPE_FLOW_NODE` / `COMPONENT_TYPE_PROCESSOS` types
  and constants (alias of `ProcessNode*`).
- `useRegistryActions` hook (alias of `useCatalogActions`).
- `useServiceRegistry` selector (alias of `useServiceCatalog`).
- i18n keys `nav.registry`, `elementPicker.registry`,
  `registry.*` (alias of `nav.services`, `elementPicker.services`,
  `services.*`).
- `Journey` / `JourneyStep` / `JourneyPlayer*` types and hooks
  (alias of `Walkthrough*`). `Walkthrough*` is the new
  canonical name.
- `nodeTypes.processos` i18n key (alias of `nodeTypes.process-node`).
- `BaseComponent.linkedDiagramId` — **NOT deprecated**; that is
  the C4 drill-down contract and remains.

### Removed

- The redundant `registryServiceId` field on `Component` and
  `CustomComponentTemplate`. The unified `serviceId` is the only
  field that points to a Service in the catalog.

## 0.1.0 - 2026-05

Initial public version: C4 diagrams with drill-down, AWS/GCP/Azure catalogs,
flows (recording + playback), journeys, undo/redo, local-first persistence
(localStorage / File System Access API), import/export (JSON, draw.io, Mermaid),
LLM-assisted diagramming, experimental real-time collaboration, and the plugin
system foundation.

This version was never tagged; the `version` field in `package.json` reads `0.2.0`
to match it.

## Earlier tags

Before 0.2.0 the project was tagged `v1` … `v2.1` without release notes.
Those tags predate the current versioning and are listed for reference only.

| Tag      | Date       | Main changes (pull requests)                                                         |
| -------- | ---------- | ------------------------------------------------------------------------------------ |
| `v2.1`   | 2026-07-03 | Structurizr (#52), storage warning (#53), File System permission recovery (#56), Docker for the server (#60), GCP icons (#66), contribution docs (#59), architecture docs (#71) |
| `v2.0`   | 2026-04-06 | Journeys (#44), LLM chat (#46)                                                        |
| `v1.9.1` | 2026-03-30 | Collaboration rewrite (#34), unknown element types (#36), external links (#37), DB table and JSON viewer nodes |
| `v1.9`   | 2026-03-24 | Scenes (#26), flow forks (#27), custom icons (#28), embed canvas (#29, #30), multiplayer (#31), editable edges (#32) |
| `v1.8`   | 2026-03-22 | Swimlanes (#25), store and export-service refactors                                  |
| `v1.5`   | 2026-03-20 | Nested panels (#18), local folder sync (#19), endpoints (#20, #21), GitHub imports (#23), i18n (#24), canvas search |
| `v1.3`   | 2026-03-14 | Refactors (#15)                                                                      |
| `v1.2`   | 2026-03-13 | Renamed from ArchFlow to Structura; registry detail panel; flow playback             |
| `v1.1`   | 2026-03-11 | Folders (#7), shortcuts (#8), store refactor (#9), element search (#13) |
| `v1`     | 2026-03-07 | Development environment setup (#5)                                                   |

[Unreleased]: https://github.com/clarkjoao/Structura/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/clarkjoao/Structura/compare/v2.1...v0.2.0
