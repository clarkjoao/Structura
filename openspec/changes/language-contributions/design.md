# Design

Read ADR-0015 first. This document says where the code goes and what it must not change.

## 1. The contract

`src/features/languages/language.types.ts` (no React):

```ts
export type LanguageProblemSeverity = "error" | "warning" | "info";

export type LanguageProblem = {
  /** Stable, language-scoped, UPPER_SNAKE: "MMD_UNKNOWN_HEADER". Part of the public contract. */
  code: string;
  severity: LanguageProblemSeverity;
  /** 1-based; absent when the problem is about the whole text. */
  line?: number;
  column?: number;
  message: LanguageText; // { key, values? } for built-ins, { text: LocalizedText } for plugins
  /** What to change, written for an agent as much as a person. */
  hint?: LanguageText;
};

export type LanguageContribution = {
  id: string; // built-in: kebab-case ("mermaid"); plugin: "<pluginId>:<id>"
  label: LanguageText;
  extensions: string[]; // without dot
  mime: string;
  /** Cheap recognition of pasted or opened text. */
  detect(text: string): boolean;
  validate(text: string): LanguageProblem[] | Promise<LanguageProblem[]>;
  parse?(text: string, ctx: ImportContext): ImportResult | Promise<ImportResult>;
  serialize?(
    diagram: DiagramSnapshot,
  ): string | PluginExportFile[] | Promise<string | PluginExportFile[]>;
  /** Markdown for agents: syntax, what maps to which element, examples. English. */
  guide: string | (() => Promise<string>);
};
```

- `ImportContext`, `ImportResult`, `DiagramSnapshot`, `PluginExportFile` and `LocalizedText` are
  the plugin API types, imported from `features/plugins/plugin.types` (types only, so no cycle).
  A language is the importer/exporter vocabulary plus `detect`, `validate` and `guide`; nothing
  new crosses into the model.
- `parse` returns the importer vocabulary as it is, positions included, and the host inserts it
  through the plugin import path (`run-plugin-import.ts` → `insertGeneratedGraph`, one undo step).
  A language never runs a layout engine of its own: a plugin language that wants placement calls
  `api.layout.place`, as the opscr importer already does.
- `LanguageText` mirrors `KindText`: built-ins use i18n keys, plugins ship their own translations.
- `guide` is English by policy (agent-facing documentation, not UI).

## 2. Registry and service

`registry.ts`: `registerLanguage`, `unregisterLanguage`, `getLanguage`, `allLanguages`,
`subscribe`, the same shape as `io-registry.ts` (snapshot + notify). Registration throws, leaving
the registry unchanged, on: a duplicate id; an id that is neither kebab-case (built-in) nor
`pluginId:kebab` (plugin); an empty `extensions`; a missing `detect`, `validate` or `guide`.

`service.ts` — the only entry later consumers call:

- `listLanguages()` → `{ id, label, extensions, canParse, canSerialize }[]`
- `detectLanguage(text)` → the first registered language whose `detect` is true, built-ins first,
  then plugins in registration order; `null` when none.
- `validateText(id, text)` → problems; an unknown id returns one `LANG_UNKNOWN` problem; a
  throwing `validate` returns one `LANG_VALIDATE_FAILED` problem with the message (never throws).
- `readGuide(id)`.
- `importText(id, text)` (into the active diagram) → `validate` first; any `error` stops it and returns the problems;
  else `parse` through the importer run path.

Call the registry at use time, never in a module-level initialiser (the LLM chunk lesson,
`registry-snapshot.guard.test.ts`).

## 3. Mermaid as a built-in language

`src/features/languages/mermaid/`:

- `detect`: the header recognition now in `guided.mermaid.parse.ts#isMermaid` (optional fence,
  front matter, `%%` comments, blank lines), moved here as `readMermaidHeader` and widened to
  `sequenceDiagram`. `isMermaid` stays as a thin wrapper with the guided header set, so its tests
  stay green unchanged.
- `validate`: header → `MMD_EMPTY`, `MMD_UNKNOWN_HEADER`; then the existing flowchart and
  sequence parsers' errors mapped to codes (`MMD_FLOWCHART_*`, `MMD_SEQUENCE_*`) with the line they
  already report. The table of codes lives next to the mapping and is tested.
- **No `parse` and no `serialize` in this change** (found while implementing). The importer
  vocabulary (`PluginComponentInput.type`) accepts C4, panel, text, catalog and plugin types only,
  so a flowchart's `process-node` shapes would come back as `unknown`; and `DiagramSnapshot`
  carries no flows, so the flow export cannot be written from it. Mermaid's import (the flow
  dialog, the guided paste) and export (the `"mermaid"` export format) stay on their current paths.
  Widening the vocabulary — flow-node shapes in `PluginComponentInput`, flows in `DiagramSnapshot`
  and `ImportResult` — is a follow-up change, needed by the MCP's `render` anyway.
- `guide`: a Markdown file under `mermaid/guide.md` (imported with `?raw`), covering the
  supported headers, what each becomes, and the known limits.

**Stays put** (ADR-0015 §2): `stepsToMermaid` / `parseMermaidToSteps` (flows slice, model data),
`guided.mermaid.parse.ts#parseMermaid` and the guided serializers (kind vocabulary).

The language's `detect` accepts more headers than the guided kind reads (`sequenceDiagram`).
`readMermaidHeader(text)` (in `languages/mermaid/header.ts`, a leaf) returns the header or `null`;
`detect` is `readMermaidHeader(text) !== null`, and the guided kind's `isMermaid` is
`readMermaidHeader` restricted to `flowchart`, `graph`, `swimlane-beta` and `journey`. A pasted
`sequenceDiagram` therefore stays an outline on a guided diagram, as today.

Decided while implementing: the guided kind reads the shared header module directly rather than
calling `detectLanguage`. Through the service it would depend on the registry being populated
(the kind's tests never run the language bootstrap), and it cannot change the outcome: built-ins
are tried first, so no plugin can claim Mermaid text.

## 4. Surfaces

- **`MermaidImportDialog`**: the error list comes from `validateText("mermaid", …)`; the build
  still calls the flowchart/sequence parsers. Same messages for the same inputs: the codes map to
  the dialog's existing i18n keys where one exists.
- **Import and export menus**: a _plugin_ language with `parse` is offered as an importer and one
  with `serialize` as an exporter (ids `language:<id>`), merged into the io-registry snapshot
  `use-plugin-contributions` already reads. Built-in languages keep the menu entries they have
  (Mermaid: the flow dialog and the `"mermaid"` export format). A plugin that registers a language
  and an importer for the same extension gets a console warning; both stay.

## 5. Plugin API 1.23.0

- `api.registerLanguage(contribution)`, capability `languages:register` (warning when undeclared,
  like `io:importers`). The id is prefixed with the plugin id by the host if not already.
- Unregistered on plugin disable, like the other contributions.
- `STRUCTURA_PLUGIN_API_VERSION = "1.23.0"`; synced types for the plugins (`sync-types`).

## 6. opscr

In `plugins/structura-plugin-opscr/src/index.tsx`, `registerImporter` + `registerExporter`
become one `registerLanguage`:

- `detect`: `apiVersion: opscr` / `kind:` at the start of a YAML document.
- `validate`: the opscr diagnostics already computed in `import-opscr.ts`, mapped to
  `{ code: "OPSCR_<rule>", line, column, severity, message }`.
- `parse` / `serialize`: the current importer and exporter functions.
- `guide`: `SKILL.md` from `src/generated/opscr-skill.ts`.

The workspace importer, the document pane and the chat context are unchanged. `manifest.json`
declares `languages:register` and requires API `^1.23.0`. The VSCode extension is untouched (it
copies `opscr-mapping`, which does not change).

## 7. Guard

`src/features/plugins/language-plugins-out-of-host.guard.test.ts` replaces the opscr guard and
keeps both of its assertions. It forbids, under `src/`, imports of: `opscr` and `opscr/*`,
`*opscr-mapping*`, `@finos/calm*`, and the plugins in its `LANGUAGE_PLUGINS` list by path or
package name. Not every plugin: a host test already imports the observability plugin, which is
not a language.

## 8. Risks

- **Behaviour drift in Mermaid surfaces.** Mitigation: no existing test file changes in tasks
  B–C except imports; the dialog keeps its messages.
- **Order of `detect`.** opscr YAML and CALM JSON cannot look like a Mermaid header, and built-ins
  are tried first, so a plugin cannot steal Mermaid text.
- **Chunking.** `features/languages` must not pull the plugin system into the main chunk; it
  imports plugin _types_ only, and the bootstrap registers Mermaid lazily from the same place the
  kinds bootstrap runs.
