# Design

## 1. Vocabulary (API 1.26.0)

- `PluginComponentInput.columns?: PluginTableColumn[]` — `{ name, dataType?, primaryKey?,
foreignKey?, unique?, nullable? }` — honoured on `type: "db-table"`, which `importedType` now
  keeps; the table's name is the input's `name`. Columns get minted ids.
- `PluginConnectionInput.technology?: string` written to `Connection.technology`.

## 2. Shared pieces

- `place.ts`: a nested grid. Leaves in rows of three inside their parent with padding; a panel is
  sized to hold its children. Deterministic, so the same text lands the same way. The canvas
  surfaces lay the result out with ELK afterwards; this only has to be readable without it.
- `catalog.ts`: `findCatalogService(family, query)` over the registered cloud families,
  normalising ids and names (`lambda`, `Amazon Lambda`, `AWS Lambda` all match `lambda`). Read at
  call time (the registry may be empty at module load).
- Each parser returns `{ result: ImportResult, problems: LanguageProblem[] }`; `validate` reports
  the problems, `parse` the result. A line a parser cannot read is a problem with its line, never
  silently dropped.

## 3. architecture-beta

`group id(icon)[Title] (in parent)?` → panel. `service id(icon)[Title] (in parent)?` → by icon:
`logos:aws-*` / `logos:google-cloud-*` / `logos:azure-*` (and the `aws:`, `gcp:`, `azure:`
prefixes) → the catalog service when one matches, else a container with the icon as technology;
`server` → container; `database`, `disk` → cylinder step; `internet`, `cloud` → system.
`junction id (in parent)?` → a `junction-or` step. Edges `a{group}?:S <?--?>? S:b{group}?`: an
arrow only on the left side reverses the connection; otherwise a → b. No labels exist in the
syntax.

## 4. C4

Calls parsed as `Name(args)` with quoted or bare comma-separated arguments; `$name=value`
arguments ignored. `Person`/`Person_Ext` → person; `System*` → system; `Container*` → container
(`techn` → technology); `Component*` → component; the `_Ext`, `Db`, `Queue` variants keep their
C4 type, with the variant written into the description's first line (`[external]`, `[database]`,
`[queue]`). `Boundary`, `Enterprise_Boundary`, `System_Boundary`, `Container_Boundary`,
`Deployment_Node`, `Node`, `Node_L`, `Node_R` with `{ … }` → panels. `Rel*`, `BiRel`,
`RelIndex` → connections (label, technology); `Rel_Back` reverses. `C4Dynamic` also yields one
flow over its relationships in statement order. Styling calls are ignored.

## 5. erDiagram

`ENTITY { type name PK|FK|UK "comment" }` → db-table with columns (`PK`, `FK`, `UK` as flags;
a `?` type suffix → nullable). Entities referenced only in relationships become empty tables.
`A ||--o{ B : label` (and the word forms) is **not** a connection: the canvas takes no edge out
of a table (`canBeConnectionSource`, the handle spec). Each relationship is written as a line in
both tables' descriptions — `places → ORDER (1 to 0..N)` on CUSTOMER, `← CUSTOMER places (…)` on
ORDER — and one warning says relationships between tables are listed there.
