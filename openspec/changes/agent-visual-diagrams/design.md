# Design

## C. Catalog first

`readC4` keeps parsing as today. For each `Person`/`System`/`Container`/`Component` (and their
`Db`/`Queue`/`_Ext` variants) it tries a catalog match, first hit wins:

1. `$sprite="<icon>"`: today the `$` arguments are dropped. They are now read, and the sprite goes
   through `catalogServiceForIcon` (the same names as `architecture-beta`, plus `icon:<name>`, see
   D).
2. The technology argument (containers and components): `findCatalogService` over the families
   in order AWS, GCP, Azure, Kubernetes. The match is exact or exact without vendor words, never
   fuzzy, so "Go", "React" or "Spring Boot" stay C4.

On a match the element's `type` becomes the catalog category and `cloudServiceId` the service,
written through the import graph (which already goes through `cloudServiceIdWrite`). The name,
technology and description are kept. A `Person` is never mapped. `System_Boundary`/`Boundary`
are panels, see B.

The match is reported as information in the render result's warnings ("Orders API drawn as AWS
Lambda"), so the agent and the user see what was inferred.

Catalog gaps: GCP Pub/Sub has no entry. Add it (and Cloud Functions, Firestore, Memorystore) when
the pack's icon set has the official icon; otherwise add an alias in
`preferredServiceByConcept`-style data that maps the name to the closest existing service (Pub/Sub
→ integration services) so the match still lands on a GCP icon. A test lists the names the skill's
templates use and checks each resolves.

## A. Guided targets

Protocol: `diagrams.render` params gain `kind?: string`. Handler:

- `kind` given with `newDiagramName` (or no target): create the diagram with
  `addDiagram(name, "context", …, { kind })`, refuse with `unsupported` when the kind is not
  registered or has no `textCapture`.
- `diagramId` given: the diagram's own kind decides. A guided diagram goes to its text capture
  even without `kind`.
- Kind path: open the diagram (`show`), `buildKindText(text)` → on `errors` return them as
  problems (`code: GUIDED_<code>`, line). Nothing is applied. On `refused`, return
  `unsupported` with the message. Otherwise `applyKindTextBuild(built)` (one undo step), and
  report `added` from the build's summary values.
- Validation for the kind path is the build itself. `structura_validate` gains the same optional
  `kind`: it builds against an empty scratch diagram of that kind and returns the errors without
  applying anything.

The skill: value stream and process views use `kind: "guided"` with `swimlane-beta` (lanes =
teams/systems, `%% phases:` = value-stream stages). `references/views.md` gets the template, and
the guide's table already documents the syntax.

## B. Meaningful panels

- `BoundaryType` gains `"bounded-context"`: `TYPE_APPEARANCE` (its own colour and a `dotted`
  outline, distinct from quantum's solid and network's dashed), `legend.ts` `TYPE_ORDER`, the
  boundary inspector's options, i18n, `llm/tools.ts` description. `isBoundaryType` guard, used
  wherever a raw string is read.
- Plugin API 1.27: `PluginComponentInput.boundaryType?: string`. `import-graph.ts` keeps it only on
  panels and only when `isBoundaryType`, otherwise drops it with no error. Snapshots expose it.
- Mermaid:
  - C4: `Boundary(alias, label, type)` reads its third argument, and `Enterprise_Boundary` /
    `System_Boundary` / `Container_Boundary` give `system`. Type words are read loosely:
    `bounded context`, `bounded-context`, `bc` → `bounded-context`; `quantum` → `quantum`;
    `network`, `vpc`, `subnet`, `zone` → `network`.
  - `architecture-beta`: a group's icon (`group orders(quantum)[Orders]`) with the same words;
    `cloud`/other icons keep today's behaviour.
- The guide documents both, and the skill gains **Context Map** (C4Container-style text with
  `Boundary(..., "bounded context")` per context, and relations labelled with the DDD pattern:
  `upstream/downstream`, `ACL`, `OHS`, `conformist`, `shared kernel`) and **Quanta**
  (`architecture-beta` groups typed `quantum`, each holding its service and its data, with
  links between quanta).

## D. Agent icons

- Protocol: `icons.add { name, svg }` → `{ id, name, created: boolean }`. Tool
  `structura_add_icon`.
- Handler: `name` trimmed, 1–60 chars; `svg` ≤ 64 KB; `sanitizeSvg(svg)` must return markup, or
  the request fails with `invalid` and the reason. A library icon with the same name
  (case-insensitive) is returned with `created: false` and never overwritten. Otherwise
  `useIconStore.addIcon({ id, name, source: { kind: "svg", svgContent: clean }, createdAt,
usageCount: 0 })`.
- Reference: `icon:<name>` in `architecture-beta` service icons and C4 `$sprite`. It resolves
  against the icon library at import through `ImportContext.resolveIcon(name) → id | null` (API
  1.27), so the language stays free of the store, and the element gets `customIconId`
  (`PluginComponentInput.iconId`, kept only when the icon exists). An unknown name is a warning in
  the import result naming `MMD_ICON_UNKNOWN`, and the element is drawn without it.
  _As built:_ validation has no icon library (a language's `validate` takes only the text), so it
  accepts any `icon:<name>`; the warning comes back with the render's warnings instead.
- Rendering is unchanged: custom icons are already drawn only through `safeSvgMarkup`.
