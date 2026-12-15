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
technology "Web client", "LDAP" or "Network" → `webclient`, `ldap` or `network`, a system panel →
`system`, a network panel → `network`, any other panel → `service` inside another panel and `ecosystem` at the top, anything else → `service`. A panel's children are a
`composed-of` (`deployed-in` for a network panel); a connection is `connects`, or `interacts` when it
leaves an actor, with the `protocol` when CALM defines it (else the technology goes in `metadata`);
a recorded flow is a flow over those connections. `unique-id` is the name as a slug, made unique.
The diagram does not say a step's shape, so a database drawn as a cylinder step is written as a
`service`.

## The CALM pane and Context

The plugin adds a pane beside the canvas (the toggle titled _CALM_): the diagram as CALM JSON, with
problems on their lines, _Reload from diagram_ and _Apply to diagram_ (one undo step).

**Context** reads the same JSON as a [C4 view](https://calm.finos.org/extensions/c4): _Full_ (all of
it), _Context · C1_ (people and systems), _Container · C2_ (what is inside one system) and
_Component · C3_ (what is inside one container), with a _Scope_ picker for the system or container
that is opened. The JSON is never changed; the canvas shows the view, and the pane keeps the full
JSON the view reads (per diagram). The default C4 mapping applies: `actor` a person, `system` a
software system, `service` / `database` / `webclient` / `data-asset` / `ldap` a container; `ecosystem`
and `network` are skipped, their children taking the nearest ancestor of another kind; containers no
system holds sit in one implicit system. `connects` and `interacts` between nodes a level hides are
lifted to the nearest ancestor it shows (those that end on one pair become one arrow). A view draws no
flows, and a relationship that runs through a skipped node (a load balancer, say) is not lifted.
Switching view redraws the diagram, so flows it had are not kept (undo reverts the switch).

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
