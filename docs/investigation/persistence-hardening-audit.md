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
| 4.1 | Integration tokens (GitHub, GitLab, DefectDojo) and LLM connection API keys are stored as plain JSON in `localStorage` through `kvStorage` (`structura:llm:connections`, the integration config keys). This is documented in `kvStorage.ts` as a known seam (`readSecretItem` / `writeSecretItem`). Any script on the origin, including a local-file plugin, can read them. | READ | READ, **FIXED**: secrets go to `sessionStorage` through `readSecretItem` / `writeSecretItem` (integration tokens, and LLM API keys stored apart from the connections, by connection id). A value an older build left in `localStorage` is moved on first read and deleted from disk. Costs: the user enters tokens again in each new tab or session. Not covered: a plugin runs unsandboxed and can read `sessionStorage` (4.8); the `extraHeaders` of an LLM connection are treated the same way (session only, by connection id, `structura:llm:connection-headers`; legacy inline values are moved on first read). |
| 4.2 | The persisted workspace (`partializeState`: diagrams, folders, userTemplates, services, activeDiagramId) contains no key or token fields, so the folder sync and JSON export do not carry the secrets in 4.1. I did not check every free-text field a user might paste a token into. | READ |
| 4.3 | No `console.*` call in `features/llm` or `features/integrations` logs a config object or header; the `llm-storage` warnings log only an error. | CLEAN |
| 4.4 | LLM chat history is persisted to `localStorage` (`CHAT_HISTORY_KEY`) and is a copy of diagram content sent to a third party. Worth a line in the privacy docs; not a code defect. | READ |

## Phase 4, round 2 — exposure channels (read only, nothing run)

| # | Finding | Status |
| --- | --- | --- |
| 4.5 | Share links (`lib/share-url`) carry the diagram plus a reader catalog of names. Neither `Diagram` nor `ServiceDefinition` has a token, key or password field, so the secrets in 4.1 cannot ride a link, a JSON export or an embed snapshot by construction. Free-text fields (descriptions, external-link URLs with a query token) are the user's to watch. | READ |
| 4.6 | Embed frames send to `window.parent` with target origin `"*"` (`embed/protocol.ts:219`, `ViewerPage.tsx:241`). The payloads are the diagram itself, ready/probe signals and snapshots, with no secrets, but any page that embeds the frame receives the diagram contents. It is the embed's purpose; worth one line in the embedding docs. | READ |
| 4.7 | `EmbedEditor` handles `STRUCTURA_EDITOR_APPLY` with no origin or source check (only `STRUCTURA_HOST_CALL` goes through `acceptsEmbedMessage`, as documented in `embed/editor/protocol.ts`). `EmbedPreview` has no check on its messages either. So `VITE_EMBED_ALLOWED_ORIGINS` limits the host API but not diagram edits: any window that can post to the frame (its parent or opener) can change the embed's own diagram. The embed holds one fresh diagram per load, so the reach is that diagram, not the workspace. | READ, **FIXED**: `EmbedEditor` and `EmbedPreview` take host messages only from `window.parent` (and from a listed origin when `VITE_EMBED_ALLOWED_ORIGINS` is set), through `acceptsHostMessage`. The origin stays open by default. Not checked against a real VSCode webview: the extension's messages must arrive with the frame's parent as `source`. |
| 4.8 | Plugin storage (`plugin:<id>:*`) is a naming convention on `defaultStorage`, not a boundary. Plugins run in the app's own JS context with no sandbox (`plugin-loader.ts`: "install is consent"), so a plugin can read the integration tokens and LLM keys from 4.1 directly. Encrypting 4.1 would not help against a plugin that runs while the key is in memory. | READ |

Takeaway for the 4.1 decision: the realistic reader of those secrets is a plugin or a script on
the origin, and neither encryption at rest nor session-only storage removes a plugin's access
while the app is in use. Session-only storage at least keeps them off disk after the tab closes.

## Round 3 — `useFileSystemStorage.ts` (the `setState` sites)

Read all of it; the two bugs below were reproduced with a throwaway test (deleted).

| # | Finding | Status |
| --- | --- | --- |
| 5.1 | `confirmOverwrite` replaces every diagram with the folder's but left `past` / `future` alone. Reproduced: after an overwrite, `undo()` swapped the replaced diagram's content back to the pre-overwrite local snapshot (the folder's component vanished). | REPRODUCED, **FIXED**: history is cleared on overwrite. |
| 5.2 | `confirmOverwrite` with no manifest (a folder of diagram files and nothing else) left `activeDiagramId` on a local diagram that the overwrite had just removed. Reproduced: active id `d-...` with `diagrams = ["d-folder"]`. | REPRODUCED, **FIXED**: `resolveActiveDiagramId` falls back to the first diagram, or none. The same guard is applied to reconnect and `syncFromFolder`. |
| 5.3 | `confirmMerge` replaces local diagrams that share an id with the folder's, and kept their history. | REPRODUCED by the same path as 5.1, **FIXED**: history of diagrams whose `updatedAt` changed is dropped, the rest kept. |
| 5.4 | Reconnect and `syncFromFolder` cleared all history (as the focus sync did, 2.4b). | **FIXED**: they keep the history of unchanged diagrams through the shared `keepHistoryForUnchangedDiagrams` (moved to `store/helpers/history-scope.ts`). |
| 5.5 | `keepHistoryForUnchangedDiagrams` (round 1) could keep a checkpoint that carries service-registry entries, and undoing it would put back registry values older than the folder's. | **FIXED**: such entries are dropped. This corrects my own 2.4 fix. |
| 5.6 | `clearStore` ("disconnect without backup") did not empty the trash. | **FIXED**. It still leaves `userTemplates`; templates have their own key and I left that alone. |
| 5.7 | After an overwrite without a manifest, `folders` and `services` stay local while the diagrams are the folder's, so a diagram can name a `folderId` this workspace does not have. | READ, **FIXED**: an overwrite without a manifest now resets `folders` and `services` (the folder says nothing about them, and the pre-overwrite backup holds them) and nulls any `folderId` / component `serviceId` that names something the workspace lacks. `userTemplates` are kept by overwrite on purpose (the folder format has no field for them, so clearing destroys data with nothing to restore from; they reference no folder or service). "Disconnect without backup" (`clearStore`) now clears them too, since they are part of the persisted workspace and would otherwise be written back. |

## Not covered yet

- Reproducing 2.4(a): needs an edit, a tab switch inside the debounce window and a newer
  manifest from a second writer.

## Suggested order

1. 3.1 (reproduced data-consistency bug, small, has an obvious guard test to add).
2. ~~2.4~~ done. Open follow-up: an external change that arrives while local edits are pending is not pulled afterwards.
3. ~~3.4~~ and ~~2.3~~ done.
4. ~~3.2~~ done (trash). ~~4.1~~ done (session only) (encrypt, session-only, or accept and document), which are
   product calls rather than code fixes.
