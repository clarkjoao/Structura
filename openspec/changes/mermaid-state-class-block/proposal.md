## Why

Mermaid's `classDiagram`, `stateDiagram` and `block-beta` were refused (`MMD_UNKNOWN_HEADER`), so an
agent asked for a lifecycle, a class model or a block layout had to redraw it as something else.
ADR-0015 already makes a language a contribution; these are three more readers on the built-in one.

## What changes

- `stateDiagram` / `stateDiagram-v2`: states as rounded steps, composite states as panels, `[*]` as a
  start or end (one per composite), `<<choice>>` as a decision, `<<fork>>` / `<<join>>` as a
  junction, transitions as labelled connections.
- `classDiagram`: classes, interfaces and enums as containers (the stereotype is the technology; the
  members are the description), namespaces as panels, relationships as connections from the class
  that holds, extends, implements or depends on to the other.
- `block-beta` / `block`: blocks as steps in their shape, `block:id … end` as a panel, arrows as
  connections.
- Coded problems `MMD_STATE_*`, `MMD_CLASS_*`, `MMD_BLOCK_*`, the agent guide, and the skill's view table.

## Not kept, and said so

- Notes, styling, `click`/`link`; the `--` that splits a composite state into concurrent regions
  (merged, with a warning).
- A block diagram's cell grid (`columns`, `:span`, `space`): Structura arranges every imported
  diagram itself (measured: an edgeless import is re-laid out too), so only blocks, shapes, nesting
  and arrows carry over. `(( ))` is drawn as a pill because the host's `circle` is the start marker.
- No new plugin API field; the vocabulary of 1.26–1.28 is enough.

## Impact

`header.ts`, three readers beside `er.ts`, `parse.ts`, `validate.ts`, `place.ts` (`mergeConnections`),
i18n (en, pt-BR), guide, docs. No change to the host's layout.
