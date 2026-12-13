# Spec Delta

## Purpose

Lets the host offer, validate, import and export text languages without knowing any of them, so
built-in and plugin languages (a private one included) reach every surface — and later every agent
surface — through one contract.

## ADDED Requirements

### Requirement: Languages register through one validated contract

Text languages SHALL be registered through a single registry. A contribution SHALL declare an id,
a label, at least one file extension, a MIME type, `detect`, `validate` and `guide`, and MAY
declare `parse` and `serialize`. Registration SHALL fail loudly and leave the registry unchanged
for a duplicate id, an id that is neither lowercase kebab-case (built-in) nor `pluginId:kebab-id`
(plugin), an empty extension list, or a missing `detect`, `validate` or `guide`. Built-in
languages SHALL register through the same registry and contract plugins use.

#### Scenario: Duplicate id

- **GIVEN** the built-in language `mermaid` is registered
- **WHEN** another contribution registers with the id `mermaid`
- **THEN** registration throws an error naming the id, and the first contribution stays registered

#### Scenario: Missing validate

- **WHEN** a contribution without `validate` is registered
- **THEN** registration throws and `listLanguages()` does not include it

### Requirement: Validation reports coded, located problems and never throws

`validateText(id, text)` SHALL return a list of problems, each with a stable code, a severity
(`error`, `warning`, `info`), a localized message, and, when the problem has a place, a 1-based
line and column. A problem MAY carry a fix hint. For an unknown id it SHALL return one
`LANG_UNKNOWN` error. When a language's `validate` throws, it SHALL return one
`LANG_VALIDATE_FAILED` error carrying the thrown message, and SHALL NOT throw.

#### Scenario: Unknown header

- **WHEN** `validateText("mermaid", "pie\n  \"a\": 1")` is called
- **THEN** it returns an error with code `MMD_UNKNOWN_HEADER` on line 1

#### Scenario: A language that throws

- **GIVEN** a plugin language whose `validate` throws "boom"
- **WHEN** `validateText` is called for it
- **THEN** it returns one `LANG_VALIDATE_FAILED` error whose message contains "boom"

### Requirement: Importing text validates first and places through the host

`importText(id, text)` SHALL validate the text first. When any problem is an error, it SHALL
change nothing and return the problems. Otherwise it SHALL run the language's `parse` through the
same import path plugin importers use, into the active diagram, as one undo step. A language SHALL
NOT run a layout engine of its own; a plugin language places through `api.layout.place`. A
language without `parse` SHALL return `cannot-parse` and change nothing.

#### Scenario: Invalid text changes nothing

- **GIVEN** a diagram with three elements and a language whose `validate` reports an error
- **WHEN** `importText` is called for it
- **THEN** the diagram still has exactly the three elements and the undo stack is unchanged

#### Scenario: Valid text

- **GIVEN** a language whose `parse` returns two components and one connection
- **WHEN** `importText` is called with valid text
- **THEN** two elements and one connection are added, and one undo removes them

#### Scenario: Mermaid cannot be imported through the service yet

- **WHEN** `importText("mermaid", "flowchart LR\n  A --> B")` is called
- **THEN** it returns `cannot-parse` and the diagram is unchanged

### Requirement: Recognition is ordered and built-ins come first

`detectLanguage(text)` SHALL return the first registered language whose `detect` accepts the
text, trying built-in languages before plugin languages, and plugin languages in registration
order; it SHALL return null when none does.

#### Scenario: Mermaid is not stolen

- **GIVEN** a plugin language registered after the built-ins whose `detect` accepts every text
- **WHEN** `detectLanguage("flowchart LR\n  A --> B")` is called
- **THEN** it returns `mermaid`

### Requirement: Mermaid is a built-in language with unchanged behaviour

Mermaid SHALL be registered as the built-in language `mermaid`. Its `detect` SHALL accept the
headers `flowchart`, `graph`, `swimlane-beta`, `journey` and `sequenceDiagram` after an optional
fence, front matter, blank lines and `%%` comments. Its `validate` SHALL report, with codes and
lines, the same errors the flowchart and sequence importers report today. It SHALL NOT declare
`parse` or `serialize` in this change: its import and export keep their current paths. Every
existing Mermaid import, export, paste and copy SHALL produce the same result as before this change.

#### Scenario: The guided kind still reads swimlanes

- **GIVEN** a guided diagram in kind mode
- **WHEN** the author pastes the Mermaid documentation's `swimlane-beta` example
- **THEN** the journey is built exactly as before this change

#### Scenario: A sequence diagram pasted on a journey stays an outline

- **GIVEN** a guided diagram in kind mode
- **WHEN** the author pastes a text starting with `sequenceDiagram`
- **THEN** it is read as an outline, as before this change

#### Scenario: Export is identical

- **GIVEN** a diagram with two recorded flows
- **WHEN** it is exported as Mermaid
- **THEN** the file is byte-for-byte the one produced before this change

### Requirement: Languages appear in the import and export menus

A plugin language with `parse` SHALL be offered as an importer for its extensions, and one with
`serialize` SHALL be offered as an exporter, from the same contribution, without a separate
importer or exporter registration. Built-in languages SHALL keep the menu entries they have. Labels SHALL go through i18n (en and pt-BR) for built-ins and
through `LocalizedText` for plugins.

#### Scenario: A plugin language in the menus

- **GIVEN** a plugin that registers a language with `parse`, `serialize` and extension `calm.json`
- **WHEN** the author opens the import menu and the export menu
- **THEN** both list the language by its label

### Requirement: Plugins register languages through API 1.23.0

The plugin API SHALL be version 1.23.0 and SHALL offer `registerLanguage(contribution)` under the
capability `languages:register`. A plugin that calls it without declaring the capability SHALL get
the same undeclared-capability warning the importer capability gives. A plugin's languages SHALL
be unregistered when the plugin is disabled. The change SHALL be additive: plugins built for
earlier versions SHALL load unchanged.

#### Scenario: Disabling removes the language

- **GIVEN** the opscr plugin is enabled and its language is listed
- **WHEN** the plugin is disabled
- **THEN** `listLanguages()` no longer lists it, and neither menu offers it

### Requirement: The opscr plugin is one language contribution

The opscr plugin SHALL register a single language contribution whose `parse` and `serialize` are
its current importer and exporter, whose `validate` maps opscr diagnostics to `OPSCR_*` codes with
their line, and whose `guide` is the bundled opscr-architect skill. Importing and exporting an
opscr file SHALL produce the same result as before this change.

#### Scenario: Same import

- **WHEN** a fixture `.opscr.yaml` is imported through the language
- **THEN** the elements, connections and warnings equal those of the previous importer

### Requirement: No language plugin is imported by the host

Nothing under `src/` SHALL import a language plugin or its language package: `opscr` and its
subpaths, any `opscr-mapping` module, `@finos/calm*`, and the language plugins by path or package
name (`structura-plugin-opscr`, `structura-plugin-calm`; a new language plugin adds itself to the
guard's list). Plugins that are not languages (element packs, observability) are out of scope. A test SHALL enforce it, and the opscr projection SHALL NOT come back to `src/lib`.

#### Scenario: A stray import

- **WHEN** a file under `src/` imports from `structura-plugin-calm`
- **THEN** the guard test fails and names the file

### Requirement: Repository hard rules hold

Every user-visible string the change adds SHALL be an i18n key present in both `en.json` and
`pt-BR.json`. The change SHALL add no persisted field and no persistence-schema migration, SHALL
touch storage only through `IStoragePort`/`kvStorage` if at all, SHALL use type guards for
language ids (no raw string comparisons in callers), and SHALL use no `any` or `as unknown as`.

#### Scenario: Locale coverage

- **WHEN** the i18n coverage test runs
- **THEN** every new key exists in both locales
