## Why

CALM (FINOS Common Architecture Language Model) is the architecture-as-code format the project was
inspired by, next to Mermaid and opscr. ADR-0015 already makes a language a contribution; a plugin
can add one without touching the host, as opscr does.

## What changes

A plugin, `plugins/structura-plugin-calm` (capability `languages:register`, API `^1.27`), with one
language: import a CALM architecture, export a diagram as CALM JSON, validate with `CALM_*` coded
problems (line and column for JSON errors), and a guide for agents.

- Nodes by `node-type` (actor → person, system/ecosystem → system, service → container, webclient /
  ldap / network → a container with that technology, database → cylinder, data-asset → document, any
  other type a container naming it).
- `connects` and `interacts` → connections (`protocol` the technology), `deployed-in` /
  `composed-of` → nesting (the holder becomes a panel), flows → recorded flows.
- Controls, interfaces, metadata, ADR links and `options` are read and not drawn, with one warning.

## Verified

The FINOS getting-started example (`conference-signup-with-flow`, Apache-2.0) validates clean, is
drawn, and round-trips through export to valid CALM; installed in a real tab and rendered with
`structura_render`. The schema is `core.json` / `flow.json` of the `draft/2026-03` tree and the
release 1.3 URLs the repository's own architectures cite.

## Not done

- A pattern (`.pattern.json`) is not a CALM architecture and is not read.
- Writing back loses what the diagram does not say: a cylinder step has no type in the snapshot, so
  it is written as a `service`.
- No host change; the language id is `structura-plugin-calm:calm` (the host prefixes it).
