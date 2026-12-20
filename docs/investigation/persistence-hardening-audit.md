# Persistence hardening — audit (round 1)

Scope: the three open ROADMAP items under "Persistence Hardening" (phases 2, 3, 4).
Method: read the code, grep for bypasses, and reproduce each claimed bug with a throwaway
Vitest case (deleted afterwards). Nothing in `src/` was changed by this audit.

Status legend: **REPRODUCED** (ran it, saw the wrong result) · **READ** (found by reading the
code, not run) · **CLEAN** (looked, nothing wrong).

## Phase 2 — broken architectural contracts

| # | Finding | Status |
| --- | --- | --- |
| 2.1 | No `localStorage` / `sessionStorage` / `indexedDB` use outside `infrastructure/persistence/` (non-test). The ADR-0007 rule holds. | CLEAN |
| 2.2 | `useDiagramStore.setState` outside the slices: the hydration paths under `infrastructure/persistence/` (legitimate: they replace the workspace from disk), `collaboration/` (legitimate: remote ops must not write local history), `embed/arrange.ts`, and two others below. | READ |
| 2.3 | `diagram-kinds/actions.ts:76` writes `direction` onto a freshly created diagram with a raw `setState`, so the diagram's `updatedAt` is not touched and no slice invariant runs. Harmless today because the diagram is brand new, but it is the one place that bypasses a slice for diagram content. A `setDirection`-style action would remove the bypass. | READ, **FIXED**: `addDiagram` takes `direction` in its options (left to right stays stored as none), and `createKindDiagram` passes it instead of writing with `setState`. |
| 2.4 | `hooks/useWorkspaceFocusSync.ts:80` replaces `diagrams`, `services` and `folders` wholesale when the folder manifest is newer than the last sync, and sets `past: []` / `future: []` for **every** diagram. There is no check for edits that have not been flushed yet (the persist debounce is 1 s, `PERSIST_DEBOUNCE_MS`), and `saveStatus.store` is not consulted. Two consequences: (a) unflushed local edits can be overwritten; (b) undo history of every diagram is lost on a pull, not only of the ones that changed. (a) is a race I did not reproduce; (b) is certain from the code. | READ, **FIXED**: the pull is skipped while `hasUnflushedFolderChanges()` is true (checked before the pull and again after the folder is read), and undo/redo entries of diagrams that came back unchanged (same `updatedAt`) are kept. Limit: while local edits are pending the external change is not pulled that time, and once our write lands the folder's manifest is ours, so a later focus will not pull it either. Merging both sides is the remote-merge dialog's job and is not done here. |
| 2.5 | `integrations/proxy.ts` forwards the caller's `Authorization` header to a user-supplied proxy URL, over `http://localhost:3000` by default. Its header comment says the proxy is "only available in development", but nothing enforces that. Not a bug in the default setup, a hardening note. | READ |

## Phase 3 — undo/redo coverage

`history-coverage.guard.test.ts` already forces every store action to be classified as
"pushes a checkpoint" or "exempt, with a reason", and it covers versions (scenes), flows and
edge layouts. The checkpoint itself (`DiagramSnapshot`) stores only per-diagram fields:
`snapshot`, `nodeLayouts`, `edgeLayouts`, `versions`, `layoutSettings`, `direction`, kind data.
So the gap is not "forgot `pushHistory`"; it is "the action changes state the checkpoint does
not hold".

| # | Finding | Status |
| --- | --- | --- |
| 3.1 | **`removeService` is not correctly undoable.** It pushes a checkpoint for the active diagram, then deletes `state.services[id]` and clears `serviceId` on components of **all** diagrams. After `undo()`: the service is **not** restored, the active diagram's component gets its `serviceId` back and now points at a service that no longer exists (dangling), and other diagrams stay cleared. Reproduced with two diagrams sharing one service: after undo, `services[id]` is absent, the active component's `serviceId` is still the old id, the other diagram's is `undefined`. Needs either a workspace-level checkpoint (services + every touched diagram) or no checkpoint plus a confirmation, but not the current half-state. | REPRODUCED, **FIXED** (checkpoint carries the removed service; undo restores it, redo removes it again; tests in `services.slice.test.ts`) |
| 3.2 | `deleteDiagram` is not undoable and also drops that diagram's `past` / `future` entries. Reproduced: undo after delete does not bring it back. The dashboard calls it from a pending-delete confirmation (`pages/dashboard/index.tsx:986`), so this is a product decision (confirm vs. trash), not an accident. | REPRODUCED (behaviour), **FIXED**: `deleteDiagram` moves the diagram to `state.trash` (persisted locally, 30 days, at most 30 entries); `restoreDiagram` / `purgeTrashedDiagram` / `emptyTrash`; dashboard has an Undo toast and a Trash dialog. The trash is not synced to the connected folder. |
| 3.3 | `deleteFolder` refuses to delete a folder that has children or diagrams, so it cannot orphan anything. Not undoable, but only an empty folder's name is lost. My first reading of this ("dangling `folderId`") was wrong. | CLEAN |
| 3.4 | `updateService` edits the global registry and syncs linked components in every diagram, with no checkpoint (the guard lists it as exempt: "sync into diagrams is derived"). Undo on the active diagram then reverts the synced fields locally while the registry keeps the new values; the next sync overwrites the undo. Same class as 3.1, lower severity. | READ, **FIXED**: `updateService` checkpoints the registry entry along with the open diagram (a field edit folds into the previous checkpoint inside the coalescing window, so one undo undoes a burst). Undo and redo swap the saved registry entries and re-sync linked elements in the other diagrams. The 3.1 field `removedServices` became `services` (`null` = absent) so removal and edit share one mechanism. |
| 3.5 | `useWorkspaceFocusSync` clears all history (see 2.4b). | READ |

## Phase 4 — sensitive data

| # | Finding | Status |
| --- | --- | --- |
| 4.1 | Integration tokens (GitHub, GitLab, DefectDojo) and LLM connection API keys are stored as plain JSON in `localStorage` through `kvStorage` (`structura:llm:connections`, the integration config keys). This is documented in `kvStorage.ts` as a known seam (`readSecretItem` / `writeSecretItem`). Any script on the origin, including a local-file plugin, can read them. | READ |
| 4.2 | The persisted workspace (`partializeState`: diagrams, folders, userTemplates, services, activeDiagramId) contains no key or token fields, so the folder sync and JSON export do not carry the secrets in 4.1. I did not check every free-text field a user might paste a token into. | READ |
| 4.3 | No `console.*` call in `features/llm` or `features/integrations` logs a config object or header; the `llm-storage` warnings log only an error. | CLEAN |
| 4.4 | LLM chat history is persisted to `localStorage` (`CHAT_HISTORY_KEY`) and is a copy of diagram content sent to a third party. Worth a line in the privacy docs; not a code defect. | READ |

## Not covered yet

- The many `setState` sites in `infrastructure/persistence/useFileSystemStorage.ts` (about 12):
  I confirmed they are hydration, not whether each one resets `past`/`future` consistently.
- Reproducing 2.4(a): needs an edit, a tab switch inside the debounce window and a newer
  manifest from a second writer.
- Share links and the embed `postMessage` protocol as exposure channels for 4.x.
- Plugin storage (`plugin:<id>:*` keys on `defaultStorage`) against the same-origin read in 4.1.

## Suggested order

1. 3.1 (reproduced data-consistency bug, small, has an obvious guard test to add).
2. ~~2.4~~ done. Open follow-up: an external change that arrives while local edits are pending is not pulled afterwards.
3. ~~3.4~~ and ~~2.3~~ done.
4. ~~3.2~~ done (trash). A decision on 4.1 (encrypt, session-only, or accept and document), which are
   product calls rather than code fixes.
