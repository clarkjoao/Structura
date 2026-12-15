# structura-plugin-calm

[FINOS CALM](https://calm.finos.org) (Common Architecture Language Model) as a Structura text
language ([ADR-0015](../../docs/adr/0015-languages-as-contributions.md), plugin API 1.23): import a
CALM architecture as a diagram, export a diagram as CALM JSON, validate with coded problems, and a
guide for agents. Capability: `languages:register`. API `^1.27`.

The language id is `structura-plugin-calm:calm` (the host prefixes the plugin id). An agent
renders CALM with `structura_render` (`language: "structura-plugin-calm:calm"`), and pasting or
opening a CALM file is recognised by its `$schema` (`calm.finos.org`) or by `nodes` carrying
`node-type`.

## What it reads

| CALM                           | In Structura                                                              |
| ------------------------------ | ------------------------------------------------------------------------- |
| `actor`                        | a person                                                                  |
| `system`, `ecosystem`          | a system (a system boundary when it holds nodes)                          |
| `service`                      | a container                                                               |
| `webclient`, `ldap`, `network` | a container with that technology (a network boundary when it holds nodes) |
| `database`                     | a database cylinder                                                       |
| `data-asset`                   | a document                                                                |
| any other `node-type`          | a container naming it (reported as info)                                  |
| `connects`                     | a connection; `protocol` is its technology, `description` its label       |
| `interacts`                    | a connection from the actor to each node                                  |
| `deployed-in`, `composed-of`   | the nodes sit inside the container, drawn as a panel                      |
| a flow's `transitions`         | one recorded flow, in `sequence-number` order                             |

Controls, interfaces, metadata, ADR links and `options` are read and not drawn; one warning says
so. Placement is the host's (`api.layout.place`); the plugin positions nothing.

## What it writes

A person → `actor`, a system → `system`, a database or table → `database`, a container with the
technology "Web client", "LDAP" or "Network" → `webclient`, `ldap` or `network`, a panel →
`ecosystem` (`network` for a network boundary), anything else → `service`. A panel's children are a
`composed-of` (`deployed-in` for a network panel); a connection is `connects`, or `interacts` when it
leaves an actor, with the `protocol` when CALM defines it (else the technology goes in `metadata`);
a recorded flow is a flow over those connections. `unique-id` is the name as a slug, made unique.
The diagram does not say a step's shape, so a database drawn as a cylinder step is written as a
`service`.

## Problems

`CALM_INVALID_JSON` (with line and column), `CALM_NOT_AN_OBJECT`, `CALM_EMPTY`, `CALM_NODE_FIELD`,
`CALM_DUPLICATE_ID`, `CALM_RELATIONSHIP_TYPE`, `CALM_UNKNOWN_NODE`, `CALM_UNKNOWN_RELATIONSHIP`,
`CALM_CONTAINMENT_CYCLE`, `CALM_MANY_CONTAINERS`, `CALM_UNKNOWN_PROTOCOL`, `CALM_UNKNOWN_NODE_TYPE`,
`CALM_OPTIONS_NOT_DRAWN`, `CALM_FLOW_TRANSITIONS`. A public contract: add, never rename.

## Build and test

```bash
npm install --legacy-peer-deps
npm run build      # dist/plugin.js: install it from the Plugins page
npm test           # the FINOS getting-started example, validation, import, export
```

`test/fixtures/conference-signup-with-flow.arch.json` is the FINOS example, unchanged (Apache-2.0).
