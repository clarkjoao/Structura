# The plugin API: versions and what changed

For people who write Structura plugins. It says where the contract lives, how versions work, what each
version added, and — the newest — what **1.28.0** changes for you. The single source of truth is
[`src/features/plugins/plugin.types.ts`](../../src/features/plugins/plugin.types.ts): every field says
in its comment which version added it. This page is the reading of that file.

## The contract and how to get it

`plugin.types.ts` is the whole public surface, and `STRUCTURA_PLUGIN_API_VERSION` in it is the
version this build of Structura serves (today **1.28.0**). Plugins in this repository copy it
verbatim into `src/types/` with `npm run sync-types` (a script they all share, see
[`plugins/structura-plugin-calm`](../../plugins/structura-plugin-calm/scripts/sync-types.mjs)); a
plugin outside the repository does the same by copying the file (and `structura-ui.d.ts` beside it, if
it uses `@structura/ui`) from the Structura version it targets. The file imports types from
`@xyflow/react`, so add `@xyflow/react` and `@types/react` as development dependencies, as the
example plugins do. You type-check against the exact contract the host ships; there is no
hand-written copy to drift.

## How versions work

- **Semver.** A new capability, method or optional field is a **minor**. Removing something or
  changing what it means is a **major**. Within a major, a plugin that worked keeps working: a new
  field is always optional, and a host that does not know a field ignores it.
- **`manifest.apiVersion` is a range** the host checks when the plugin is installed:
  `"^1.23"`, `"~1.28"`, `"1.x"`, `"1.2.3"` and `"*"` are understood. A host older than the range
  refuses the install (`incompatible-api-version`); a host of another major does too. So declare the
  **lowest minor you need**, not the newest you have seen: `"^1.23"` installs on every host from 1.23
  on, `"^1.28"` only on 1.28 and later.
- **Capabilities are declared.** Use an API without declaring its capability and the host logs a
  warning today and may refuse it later. The list is `KNOWN_PLUGIN_CAPABILITIES` in the contract;
  `plugins/README.md` has the table.
- **Optional fields degrade quietly.** When you set a field a host predates (`domain` on a 1.27 host,
  say), the older host reads the fields it knows and ignores that one. Writing the field without
  requiring the version is the usual way to use a new minor gracefully.

## What each version added

| API | Added | Capability |
| --- | --- | --- |
| 1.1 | `getActiveDiagramId`, `getDiagram` snapshots; `parentId` | `diagram:read` |
| 1.2 | One panel context for every slot | `ui:panels` |
| 1.3 | Importer results: `parentKey`, `cloudServiceId`, `technology` | `io:importers` |
| 1.4 | `document-pane` panels, `files` (a folder the user picked), the host `CodeEditor` | `ui:panels`, `files:folder` |
| 1.5 | F2 "rename symbol" in the code editor | `ui:panels` |
| 1.6 – 1.8 | The chat context: takes over the chat for diagrams the plugin owns, shows its reply as a pending change, sets the chat's title and suggestions | `llm:context` |
| 1.9 | Folder listing with modified time and size | `files:folder` |
| 1.10 | Snapshots carry `cloudServiceId` and `technology` | `diagram:read` |
| 1.11 | Code editor files, cursor line and comparison; the canvas selection | `ui:panels`, `diagram:read` |
| 1.12 | `text` elements and `panelKind` on imported panels | `io:importers` |
| 1.13 | `linkedDiagramId` (drill-down), `createDiagram` | `diagram:write` |
| 1.14 | **Versions** (read, write, upsert), workspace folders, workspace importers, recursive folder listing | `diagram:read`, `diagram:write`, `io:importers`, `files:folder` |
| 1.15 | An export may return several files (a zip) | `io:exporters` |
| 1.16 | Snapshots carry the diagram's **kind**; a move on a kind diagram is refused with a reason; panels can be scoped to kinds | `diagram:read`, `ui:panels` |
| 1.17 | **Element packs** and SVG shapes | `canvas:elements` |
| 1.18 | The host **UI kit** (`api.ui.*`, `@structura/ui`) | `ui:panels`, `ui:overlays` |
| 1.19 | `api.layout.arrange`: the canvas's layout engine | none |
| 1.20 | An edge in a layout graph carries its label and technology | none |
| 1.21 | `api.layout.place`: place an importer graph the way the canvas does | none |
| 1.22 | The selection lists every selected connection | `diagram:read` |
| 1.23 | **Text languages**: `registerLanguage` (detect, validate, parse, serialize, a guide for agents) | `languages:register` |
| 1.24 | `flowShape` on an imported `process-node` (steps, decisions, starts…) | `io:importers` |
| 1.25 | **Flows**: snapshots carry them, an import can write them; connection `key`, `interaction`, `kind` | `diagram:read`, `io:importers` |
| 1.26 | `columns` on an imported `db-table`; `technology` on an imported connection | `io:importers` |
| 1.27 | `boundaryType` on panels (`quantum`, `bounded-context`, `system`, `network`); `iconId` and `ImportContext.resolveIcon` | `io:importers` |
| **1.28** | **`domain` on panels**, in imports and in snapshots | `io:importers`, `diagram:read` |

Where the table says "an import", it means `ImportResult` from an importer or from a language's
`parse` (the same vocabulary). The details of the newer rows are in
[adding a text language](adding-a-language.md), [embedding](embedding.md) and the ADRs
([0015](../adr/0015-languages-as-contributions.md), [0017](../adr/0017-typed-catalog-first-agent-diagrams.md)).

## 1.28.0: a panel can name its own domain

### What changed

A panel that stands for a boundary (a **bounded context**, a quantum, a system) used to take its
domain from the **group it sat in**: to say "these three contexts are Sales", you nested them in a
panel called Sales. That is a level of nesting per domain, and it costs layout: the layered engine
treats the whole domain panel as one node, so the contexts outside it land in a column beyond it and
a context map reads diagonally (measured on the checkout example, [ADR-0017](../adr/0017-typed-catalog-first-agent-diagrams.md),
amendment).

1.28.0 adds an optional **`domain`** to the panel:

- **In an import** (`PluginComponentInput.domain`, a string): the panel belongs to that domain
  without being nested in one. The domain colours the panel and has one entry in the legend, exactly
  like the domain of the group a panel sits in. The name is trimmed; blank is dropped; on any type
  other than `panel` it is ignored.
- **In a snapshot** (`PluginComponentSnapshot.domain`): the panel's own domain, or `null`. A `null`
  panel still takes the domain of its group, as before — read the field for what the panel *names*,
  not for the domain the canvas resolves.
- **The rule** is: a panel's own `domain` if it has one, else the group it sits in. Everything drawn
  before 1.28 keeps its domain.

The user can set the same field from the element inspector (a *Domain* field on a boundary panel),
and the Mermaid C4 reader writes it from `Boundary(id, "Sales", "domain")`.

### Who has to do anything

**Nobody.** The field is optional and additive. A plugin written for an earlier version keeps
importing and reading exactly what it did, and a 1.28 host reads its output unchanged. Plugins in
this repository already carry the new contract (`npm run plugins:sync-check` confirms it).

### Using it in an importer

Before — a domain was a panel around its contexts:

```ts
components: [
  { key: "sales", name: "Sales", type: "panel", x: 0, y: 0 },
  { key: "orders", name: "Orders", type: "panel", boundaryType: "bounded-context", parentKey: "sales", x: 40, y: 40 },
  { key: "pricing", name: "Pricing", type: "panel", boundaryType: "bounded-context", parentKey: "sales", x: 40, y: 240 },
  { key: "billing", name: "Billing", type: "panel", boundaryType: "bounded-context", x: 600, y: 0 },
];
```

After — the domain is a field, and the contexts stay at the top level:

```ts
components: [
  { key: "orders", name: "Orders", type: "panel", boundaryType: "bounded-context", domain: "Sales", x: 0, y: 0 },
  { key: "pricing", name: "Pricing", type: "panel", boundaryType: "bounded-context", domain: "Sales", x: 0, y: 240 },
  { key: "billing", name: "Billing", type: "panel", boundaryType: "bounded-context", domain: "Finance", x: 600, y: 0 },
];
```

Two contexts with the same `domain` share a colour and one legend entry. Keep the wrapping panel
when you want an **outline** around the domain: the field draws none (the colour and the legend
carry it), the nested panel keeps its layout cost.

### Reading it

```ts
const diagram = api.getDiagram(id);
const own = diagram?.components.filter((c) => c.type === "panel" && c.domain);
// c.domain: the panel's own domain; null when it takes its group's (or has none).
```

### Writing it

`PluginDiagramChanges.add` takes the importer's components, so `applyChanges` can **add** a panel with
a `domain`. Its `update` entries do **not** change the domain of a panel that already exists in 1.28
(they rename, describe, set a technology, a catalog service or a linked diagram): that field is set
by an import and by the user. A plugin that keeps a diagram in step with its source re-imports it
(`api.layout.place` keeps what is drawn where it is) rather than updating the domain in place.

### Supporting older hosts

- If `domain` is **nice to have**, keep your `apiVersion` range where it is and set the field: a
  1.27 host ignores it, and the panel is drawn without the domain colour.
- If your plugin's output **means nothing without it**, require it: `"apiVersion": "^1.28"`. A host
  that predates it then refuses the install with `incompatible-api-version`, rather than drawing
  something wrong.

### Checking it works

Import a graph with two panels that share a `domain` and one with another. The two share a colour
and a legend entry, and none of them is nested. In a snapshot, `domain` is the string you set;
`null` on a panel you did not give one.

## Updating a plugin to a newer minor

1. Copy `plugin.types.ts` (and `structura-ui.d.ts`) from the new version, or run `npm run sync-types`
   in-repo, and type-check. A minor never breaks a build that compiled against the previous one.
2. Read the version table: adopt what helps, and raise the `apiVersion` range only for what the
   plugin cannot do without.
3. Test the plugin on the oldest host its range allows if you can: fields it predates are ignored,
   not errors.
4. Plugins in this repository: `npm run plugins:sync-check` fails when a copy of the contract is
   stale.
