# Adding a text language

Structura reads text languages without knowing any of them ([ADR-0015](../adr/0015-languages-as-contributions.md)).
A language is one `LanguageContribution`, registered the same way whether it ships with the app
(Mermaid) or with a plugin (opscr, CALM). This guide is for a plugin language.

## 1. The contribution

```ts
api.registerLanguage({
  id: "calm", // the host prefixes your plugin id: "structura-plugin-calm:calm"
  label: { text: { en: "FINOS CALM", "pt-BR": "FINOS CALM" } },
  extensions: ["calm.json", "json"], // the first one names exported files
  mime: "application/json",
  detect: (text) => /"nodes"\s*:/.test(text) && /"relationships"\s*:/.test(text),
  validate: (text) => validateCalm(text), // LanguageProblem[]
  parse: (text, ctx) => toImportResult(text, ctx), // optional
  serialize: (diagram) => toCalm(diagram), // optional
  guide: CALM_GUIDE, // Markdown for agents, English
});
```

Declare `"languages:register"` in the manifest's `capabilities` and require API `^1.23`. What each API
version added, and how to pick the range, is in [the plugin API guide](plugin-api.md).

## 2. Recognition

`detect` must be cheap and must not throw. Built-in languages are tried first, then plugins in
registration order, so `detect` cannot take Mermaid text, but it can take another plugin's: look
for something only your language has (opscr checks for `apiVersion: opscr.dev/`).

The import menu also uses `detect` on files with your extensions, because `yaml` and `json` say
little on their own.

## 3. Problems

`validate` returns every problem it finds. Each one has:

- `code`: stable, UPPER_SNAKE, prefixed with your language (`CALM_UNKNOWN_NODE_TYPE`). Agents rely
  on it to correct their output, so add codes, never rename them.
- `severity`: `error` stops an import; `warning` and `info` do not.
- `line` and `column`, 1-based, whenever you know them.
- `message` and an optional `hint`: `{ text: … }` with your own translations. Write the hint as
  the change to make (`Write the header with a direction: flowchart LR`), not as the rule broken.

## 4. Import and export

`parse` returns the importer vocabulary (`ImportResult`). The host inserts it as one undo step.
Never run a layout engine of your own: place through `api.layout.place`, as opscr does. Concepts
Structura does not have go back as `warnings`.

`serialize` receives a `DiagramSnapshot` and returns text, or several files for a zip.

A language with `parse` appears in the import menu and one with `serialize` in the export menu,
both as `language:<id>`. Do not also register an importer or exporter for the same thing.

## 5. The guide

`guide` is what an agent reads before writing your language: the syntax, what each construct
becomes in Structura, a short valid example, the problem codes and the known limits. Keep it
about what this plugin reads, not the whole language. A function returning a promise is fine
when the guide is large.

## 6. Keep the host out of your plugin

Add your plugin's name to `LANGUAGE_PLUGINS` in
`src/features/plugins/language-plugins-out-of-host.guard.test.ts`, and your language package to
its `FORBIDDEN` list. Nothing under `src/` may import either.
