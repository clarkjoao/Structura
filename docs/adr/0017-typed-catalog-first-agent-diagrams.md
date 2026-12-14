# ADR-0017 — Agents draw typed, catalog-first diagrams: meaningful panels, guided targets, their own icons

**Status:** Proposed

## Context

ADR-0015 made text languages contributions and ADR-0016 let an AI agent draw in the open tab
through them. Using it on a real brief, a video about saga orchestration and choreography, showed
where the result falls short of what an architect expects from a tool whose point is to draw
*good-looking* architecture:

- **Generic boxes where a cloud diagram is expected.** Only `architecture-beta` reaches the
  catalog (AWS, GCP, Azure, Kubernetes icons). In a C4 view, `Container(api, "Orders API",
  "AWS Lambda")` becomes a plain C4 container, although the technology names a catalog service.
- **Panels without meaning.** Structura already models what a boundary stands for
  (`boundaryType`: `quantum`, `system`, `network`) and draws each type differently, with a legend.
  No import sets it, so an agent cannot draw an architecture quantum or a DDD bounded context
  with that meaning. A bounded context has no type at all.
- **Processes drawn as a plain flowchart.** A value stream or business process read through the
  language contract becomes a box-and-arrow flowchart. The guided kind (ADR-0014) already draws the
  same Mermaid (`swimlane-beta`, `journey`, a flowchart with lanes) as a journey with lanes and
  phases, which is what an architect wants for those views. Agents cannot reach it: every render
  goes through the language contract into a freehand diagram.
- **No icon of their own.** An organisation's own systems (a core banking platform, a vendor
  product) have no catalog icon. The user can add an SVG to the icon library by hand; an agent
  cannot.

## Decision

**1. Catalog first.** A language maps any element it can onto a catalog service, not only
explicit icons. In Mermaid, a C4 element whose technology or `$sprite` names a catalog service
becomes that service, keeping its C4 name, technology and description. The match uses the existing
catalog lookup (`findCatalogService`), so it only fires on a real service name: "Go" or "React"
stay C4. The skill assumes AWS when the user names no cloud, and says so as an assumption.

**2. Boundaries carry their meaning through the import vocabulary.** `boundaryType` joins the
plugin import vocabulary (API 1.27), so built-in and plugin languages set it the same way. A new
type, `bounded-context`, joins `quantum`, `system` and `network`, with its own outline and legend
entry. A DDD *domain* is not a new type: the domain of an element is already the panel it sits
in, coloured by its name. Mermaid sets the type from the C4 `Boundary(alias, label, type)`
argument and from an `architecture-beta` group's icon (`group orders(quantum)[Orders]`).

**3. A render can target a kind.** `diagrams.render` takes an optional `kind`. With
`kind: "guided"` the bridge creates a guided diagram and hands the text to that kind's own text
capture, the path the guided paste already uses. Kinds keep their own readers (ADR-0014); the
bridge only routes to them. A render into an existing diagram uses that diagram's kind.

**4. Agents may add icons, as data, under the same rules as a user's upload.** A new bridge method
`icons.add(name, svg)` passes the SVG through the sanitizer every stored SVG already goes through
(`sanitizeSvg`). It refuses markup over 64 KB or markup that does not survive sanitizing, and adds
the icon to the local icon library. Languages reference it as `icon:<name>` (an
`architecture-beta` icon, a C4 `$sprite`). An agent only adds: a name already in the library
returns the existing icon, never replaces it, consistent with ADR-0016's "adds and reads".

## Consequences

- C4 views look like cloud diagrams without the agent learning a second syntax. The catalog
  match is by name, so a technology that happens to name a service ("Kafka", "Redis") becomes that
  catalog element. That is usually what the architect means, but it may surprise.
- `bounded-context` is a new persisted value. Older builds read it as an unknown type and draw the
  panel as before: `boundaryType` is optional and its absence is the plain panel.
- Plugin API 1.27 adds `boundaryType`. Plugins written before it are unaffected.
- The bridge now knows that kinds exist, though not what any kind does. If a kind registers no
  text capture, rendering into it is refused with a clear error.
- **Agent-supplied SVG is new input from outside the user's hands.** It goes through the same
  sanitizer as files, share links and plugins, and is shown only through `safeSvgMarkup`. A
  sanitizer bug would now also be reachable from an agent. The size cap and the add-only rule
  bound the damage to a cluttered icon library, which the user cleans by hand.
- The icon library grows with each agent's icons. Nothing removes them automatically.
