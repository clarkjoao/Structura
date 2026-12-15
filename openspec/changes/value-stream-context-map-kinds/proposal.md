## Why

The Value Stream and the Context Map were views an agent drew with other machinery: a value stream
as a guided journey with no measures, a context map as C4 boundaries with no vocabulary for how
contexts relate. Both have a vocabulary of their own (cycle time, wait time, flow efficiency; the
DDD relationship patterns), and ADR-0014 is the place for a diagram that has one.

## What changes

Two built-in kinds on the existing contract, no new host concept beyond a small `KindEdit`
extension (`boundaryType`, `domain` on added and updated panels).

- `value-stream`: process steps in a line, a supplier and a customer at the ends; each step's cycle
  time, wait time (minutes) and % complete & accurate in its kind data; the inspector tab edits
  them; a tag on each step and an overlay band give the lead time, the value-added time and the
  flow efficiency. Text format, line arrangement, palette, quiet check for an unmeasured step.
- `context-map`: bounded-context panels (and external systems); a connection's label names a DDD
  pattern (eight, in English and Portuguese, plus abbreviations); upstream → downstream where the
  pattern has a direction; arrangement by upstream distance; quiet marker for an unnamed pattern.
  Text format, palette.
- Agents: `kind: "value-stream" | "context-map"` on `structura_validate` / `structura_render` (chat
  and MCP), described in the tools and the skill.

## Not done

- The Text panel's whole-diagram editing (`writeBase` / `reconcile`), text suggestions, templates
  and review presets that the guided kind has: only add-from-text and write-back are here.
- Metrics on a connection (an inventory's quantity, a transfer time between steps) and the usual
  value-stream timeline ladder: the totals are one band, not a drawn ladder.
- Choosing a relationship's pattern from a list in the connection panel: kinds have no connection
  inspector yet, so the pattern is the label (edited like any label, or by text).
- Patterns' upstream/downstream roles beyond the arrow (which side is the OHS or the ACL).
- Plugins' access to `registerDiagramKind` stays closed.
