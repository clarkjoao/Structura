# Proposal

## Why

A connection has one direction, source → target, and that one direction is asked to mean three
things at once: which handle the edge uses (ADR-0013: it leaves the source's output side and
arrives at the target's input side), the relation the author declared, and where the arrowhead
points. The arrowhead is the only one of the three a reader looks at to learn **which way the data
goes and who depends on whom** — and it cannot be set apart from the other two.

A reader of the diagram hits it with a message broker. An ECS service **publishes** to Kafka: data
flows ECS → Kafka. A consumer **subscribes** to Kafka: the author draws consumer → Kafka (the
consumer is what knows about the topic), but the data flows Kafka → consumer. The arrow has to
point at the consumer, and today it cannot without changing the connection's ends:

- The panel's "swap" button exchanges source and target. That moves the arrow, but also the
  handles and the relation, and it leaves an arrowhead stored on the edge's own style
  (`style.markerStart` / `markerEnd`, from the marker quick action or an import) on the same
  _end_, so the arrow ends up on the wrong node. Observed in `swapConnectionEnds`
  (`connection-semantics-migration.ts:37`), which never touches `style`.
- The panel's "Direction" offers only unidirectional and bidirectional. The pre-v16 `"reverse"`
  value (an arrowhead at the source) was removed, and the migration turns any `"reverse"` it finds
  into a swapped connection on every load.
- The node's Connections tab, where the author is when they look at "who talks to Kafka", has no
  way to turn an arrow at all.

## What Changes

The edge says **that two elements are related**; the arrow says **which way the data flows**.
They become two settings.

- **A third data-flow value**: `Connection.direction` gains `"backward"` — the arrowhead at the
  source, none at the target. `"unidirectional"` (arrow at the target, the default) and
  `"bidirectional"` keep their meaning. No new field.
- **The arrow no longer moves the edge.** Source, target, handles, routes, layout ranking and the
  relation in exports stay as stored. Only the arrowheads follow the flow. A back-edge keeps
  reading as one (ADR-0013 is untouched).
- **The inspector says it as data flow**: the connection panel's "Direction" becomes "Data flow"
  with three choices — to the target, to the source, both — and the multi-connection panel offers
  the same. The Connections tab of a node shows each row's flow with a small arrow and lets the
  author turn it in place.
- **Swap keeps the picture.** Exchanging source and target now keeps the arrowheads on the same
  nodes: the flow value is mirrored (`unidirectional` ⇄ `backward`) and an arrowhead stored on the
  edge's style is mirrored with it. Swapping changes the relation, not what the arrow shows.
- **Exports follow the arrow.** draw.io already reads the effective markers. The Mermaid export
  writes a backward edge from the node the data leaves.
- **Robust to the unknown**: an edge carrying a `direction` this build does not know draws as
  unidirectional instead of failing, so a peer or a file from a newer build cannot break the
  canvas.

## Out of scope

- **Geometry that follows the arrow** (sides, ELK ranks and routes computed from the flow instead
  of the stored ends). It is a larger change to the hard rule of ADR-0013; this change keeps the
  rule and lets a backward edge look like the deliberate back-edge it is.
- Per-node-pair rules ("a consumer of a topic is always backward").
- Plugin API: connections are exposed there without a direction, and stay so.

## Capabilities

### New Capabilities

- `connection-data-flow`: the arrow's flow as a setting of its own.

### Modified Capabilities

None archived yet; `canvas-edge-selection` (multi-edge panel) gains the same control.

## Impact

- `src/features/diagram/model/connection.types.ts`, `connection-defaults.ts` (resolver, fallback).
- `src/features/diagram/utils/connection-semantics-migration.ts` (`swapConnectionEnds`).
- `src/features/canvas/panels/ElementPanel/ConnectionPanel.tsx`, `MultiEdgePanel.tsx`,
  `connectionPatches.ts`, `components/ConnectionsTab.tsx`.
- `src/lib/export-service` (Mermaid); draw.io and the legend need no change (they use the
  resolver); a test per surface proves it.
- LLM: the edge tools and the serializer may name the flow (optional, last).
- i18n en + pt-BR. No store action, persistence schema, collaboration allowlist or plugin API
  change.
