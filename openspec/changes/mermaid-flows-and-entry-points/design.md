# Design

## 1. Flows in the snapshot (read)

`toDiagramSnapshot` adds `flows: PluginFlowSnapshot[]` from the snapshot it already resolves
(Version applied). Steps are listed in reading order (entry first, then `next` and branches,
depth first, then the unreached ones), each a plain copy of the step's text fields with `null` for
absent ones. `toConnectionSnapshot` adds `interaction` and `kind` from
`resolveConnectionSemantics`, so a pre-v16 `intent` reads as today.

## 2. Flows in an import (write)

`PluginConnectionInput.key` names a connection for steps. `interaction`/`kind` are kept when
valid. `ImportResult.flows[]` = `{ name, description?, entryKey?, steps: PluginFlowStepInput[] }`;
a step has a `key` and the snapshot's fields, with `componentKey`/`connectionKey` naming batch
keys or existing ids, and `next`/`branches[].next` naming step keys.

`toGeneratedGraph` validates flows (drops steps without a string key, unknown `next` targets,
unknown kinds) into `GeneratedFlowInput`. `insertGeneratedGraph(nodes, edges, { flows })` writes
them in the same `set()` and the same checkpoint: step ids are minted, references resolved (batch
first, then existing ids when `linkExisting`), an unresolved reference is dropped from the step,
the entry is `entryKey` or the first step, and `mermaid` is computed with `stepsToMermaid`. While
a Version is shown, flows are not written (they belong to the base) and the result says how many
were skipped.

## 3. Mermaid

- `serialize(diagram)`: rebuild minimal records from the snapshot and call `stepsToMermaid`, whose
  parameters narrow to the fields it reads (`Pick<Component, "name" | "parentId" | "type">`,
  `Pick<Connection, "sourceId" | "targetId" | "label" | "interaction" | "kind" | "intent">`), then
  the same Markdown as `exportMermaid`. A test pins it byte for byte against `exportMermaid`.
- `parse` of `sequenceDiagram`: `parseMermaidSequence(text, {}, {}, anchor)` mapped to inputs — box
  panels, participants, keyed connections with their semantics, and one flow named after the
  first line of a `title`, else "Mermaid sequence".

## 4. Paste

`useCanvasMediaPaste`, after the guided kind's `pasteKindText` declined: `detectLanguage(plain)`;
if the language can parse, `importText` it, toast problems or warnings, select what was added and
lay it out through the canvas's existing new-node layout. Plain text no language recognises keeps
today's behaviour.

## 5. Import modal

A built-in "Mermaid" format card. Selected, it shows a text area and accepts `.mmd`/`.mermaid`
files. Problems from `validateText` are listed under the text area. Import: in the editor
(`allowPluginImporters`), `importText` into the active diagram; on the dashboard, `addDiagram` in
the target folder named after the file (or "Mermaid"), open it, then `importText`.
