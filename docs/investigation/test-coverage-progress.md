# Unit test coverage progress (ROADMAP: "Increase unit test coverage to 80%+")

## How it was measured

`vitest.config.ts` scopes `coverage.include` to the `@structura/view` files (held to 90%), so
`npm run test:coverage` does not measure the app. The whole-app numbers below come from:

```
npx vitest run --coverage \
  --coverage.include='src/**/*.{ts,tsx}' \
  --coverage.exclude='**/*.test.*' --coverage.exclude='src/components/ui/**' \
  --coverage.reporter=json-summary
```

Provider `v8` (`@vitest/coverage-v8`, already a dependency). `src/components/ui/**` (generated
shadcn) is excluded. The run also counts the few `server/src` files the glob reaches.

## Overall

| Metric     | Baseline | After  |
| ---------- | -------- | ------ |
| Lines      | 76.45%   | 77.86% |
| Statements | 74.49%   | 75.84% |
| Branches   | 66.62%   | 67.87% |
| Functions  | 71.53%   | 72.24% |
| Tests      | 6464     | 6611   |

Round 1 stopped short of 80% (about 860 more covered lines were needed); see Round 2.

## Per directory (lines)

| Directory                       | Before | After |
| ------------------------------- | ------ | ----- |
| `src/features/diagram`          | 91.0%  | 93.3% |
| `src/features/llm`              | 70.5%  | 72.3% |
| `src/infrastructure/persistence`| 64.4%  | 70.2% |
| `src/lib/diagram-preview`       | 17.9%  | 73.8% |
| `src/pages`                     | 37.1%  | 44.5% |
| `src/features/integrations`     | 49.6%  | 53.2% |
| `src/features/canvas` (unchanged) | 72.3% | 72.3% |

## Per file (lines)

| File                                         | Before | After  |
| -------------------------------------------- | ------ | ------ |
| `lib/diagram-preview/generatePreviewSvg.ts`  | 5.7%   | 95.1%  |
| `pages/services/application/syncServiceFromSources.ts` | 0% | 100% |
| `features/diagram/utils/version.utils.ts`    | 70.8%  | 99.0%  |
| `features/diagram/utils/flow-mermaid.ts`     | 74.2%  | 100%   |
| `features/llm/apply-diagram-patch.ts`        | 34.3%  | 87.1%  |
| `features/diagram/store/persist.config.ts`   | 80.8%  | 90.5%  |
| `infrastructure/persistence/FileSystemAdapter.ts` | 55.4% | 81.1% |
| `pages/useWorkspaceImport.ts`                | 13.5%  | 92.1%  |
| `features/llm/patch-parser.ts`               | 76.6%  | 89.1%  |

## Where the uncovered lines are (ranking, baseline)

Most uncovered lines are React UI (`features/canvas` 4095, mostly components with 0-5% such as
`DiagramCommandPalette`, `NodeQuickActionsBar`, `DiagramSidebar`, `ElementCatalog`,
`CollabPresenceLayer`, `Canvas`), which need component tests rather than logic tests. The
real-logic modules, ranked by uncovered lines before this work:

1. `infrastructure/persistence/useFileSystemStorage.ts` (240) - not done (React hook around the adapter)
2. `infrastructure/persistence/FileSystemAdapter.ts` (196) - done
3. `features/llm/store.ts` (150) - not done (streaming `sendMessage`, needs a fake provider)
4. `lib/diagram-preview/generatePreviewSvg.ts` (115) - done
5. `infrastructure/persistence/fileSystemBoot.ts` (97) - not done
6. `features/diagram/store/persist.config.ts` (81) - done
7. `pages/useWorkspaceImport.ts` (77) - done
8. `features/diagram/utils/version.utils.ts` (56) - done
9. `pages/services/application/syncServiceFromSources.ts` (55) - done
10. `lib/export-service/import-drawio.ts` (53), `features/agent-bridge/handlers.ts` (47),
    `features/llm/apply-diagram-patch.ts` (46, done), `features/diagram/utils/flow-mermaid.ts`
    (39, done), `features/llm/patch-parser.ts` (41, done)

## Tests added

- `src/lib/diagram-preview/generatePreviewSvg.test.ts`
- `src/pages/services/application/syncServiceFromSources.test.ts`
- `src/features/diagram/utils/version.compare.test.ts`
- `src/features/diagram/utils/flow-mermaid.steps.test.ts`
- `src/features/llm/apply-diagram-patch.test.ts`
- `src/features/llm/patch-parser.tools.test.ts`
- `src/features/diagram/store/persist.legacy-shapes.test.ts`
- `src/infrastructure/persistence/FileSystemAdapter.permissions.test.ts`
- `src/pages/useWorkspaceImport.test.tsx`

## Round 2

Same measurement command as above (baseline taken on `test/coverage-progress`, before any round-2
test).

| Metric     | Round 1 | Round 2 |
| ---------- | ------- | ------- |
| Lines      | 77.86%  | 80.08%  |
| Statements | 75.85%  | 77.93%  |
| Branches   | 67.88%  | 69.33%  |
| Functions  | 72.25%  | 73.51%  |
| Tests      | 6611    | 6839    |

**80% of lines is reached** (31936 of 39880 under this measurement, about 270 lines over the
line), so the ROADMAP item is ticked. The margin is thin: widening the glob or un-excluding
`src/components/ui/**` would move it, so keep the measurement command above when comparing.

| File (lines)                                              | Before | After | Uncovered before -> after |
| --------------------------------------------------------- | ------ | ----- | ------------------------- |
| `infrastructure/persistence/useFileSystemStorage.ts`      | 24.1%  | 94.6% | 240 -> 17 |
| `infrastructure/persistence/fileSystemBoot.ts`            | 63.1%  | 97.7% | 97 -> 6 |
| `features/llm/store.ts`                                   | 65.4%  | 88.2% | 150 -> 51 |
| `lib/export-service/import-drawio.ts`                     | 79.7%  | 95.4% | 53 -> 12 |
| `features/agent-bridge/handlers.ts`                       | 74.0%  | 91.7% | 47 -> 15 |
| `features/llm/providers/proxy.ts`                         | 32.0%  | 100%  | 34 -> 0 |
| `lib/clipboard/clipboard.ts`                              | 50.7%  | 100%  | 36 -> 0 |
| `features/viewer/hooks/useStructuraFile.ts`               | 25.6%  | 100%  | 32 -> 0 |
| `features/diagram/store/slices/patterns.slice.ts`         | 54.1%  | 100%  | 34 -> 0 |
| `lib/diagram-preview/useDiagramPreviewSync.ts`            | 2.3%   | 95.5% | 43 -> 2 |
| `features/canvas/hooks/useCanvasMediaPaste.ts`            | 10.9%  | 98.4% | 57 -> 1 |
| `features/canvas/hooks/useServiceFocusFromUrl.ts`         | 0%     | 100%  | 35 -> 0 |
| `features/canvas/hooks/useElementFocusFromUrl.ts`         | 0%     | 100%  | 33 -> 0 |
| `features/canvas/chat/useMentionSearch.ts`                | 0%     | 97.8% | 45 -> 1 |
| `features/collaboration/utils/copyText.ts`                | 0%     | 100%  | 41 -> 0 |

| Directory (lines)                 | Before | After |
| --------------------------------- | ------ | ----- |
| `src/infrastructure/persistence`  | 70.2%  | 86.7% |
| `src/lib/clipboard`               | 53.8%  | 100%  |
| `src/lib/diagram-preview`         | 73.8%  | 94.9% |
| `src/lib/export-service`          | 84.0%  | 88.4% |
| `src/features/llm`                | 72.3%  | 76.5% |
| `src/features/agent-bridge`       | 67.1%  | 79.3% |
| `src/features/viewer`             | 74.8%  | 81.5% |
| `src/features/collaboration`      | 73.0%  | 76.6% |
| `src/features/canvas`             | 72.3%  | 73.5% |

### Tests added in round 2

- `src/infrastructure/persistence/useFileSystemStorage.actions.test.tsx` (connect, merge,
  overwrite, push, disconnect with and without backup, remote-tab writes, boot paths)
- `src/infrastructure/persistence/fileSystemBoot.sync.test.ts` (folder flush, moves, deletes,
  retries, partial commits, icon hydration, folder sync)
- `src/features/llm/store.sendMessage.test.ts` (single-shot `sendMessage`: routing, streaming,
  analysis, previews, `@ref` passes, accept/reject, errors)
- `src/lib/export-service/import-drawio.foreign.test.ts` (draw.io files not written by
  Structura, compressed diagrams, edge styles)
- `src/features/agent-bridge/handlers.direct.test.ts` (validate, get, export, render, screenshots)
- `src/features/llm/providers/proxy.test.ts`
- `src/lib/clipboard/clipboard.reads.test.ts`
- `src/features/viewer/hooks/useStructuraFile.test.tsx`
- `src/features/diagram/store/slices/patterns.slice.userTemplate.test.ts`
- `src/lib/diagram-preview/useDiagramPreviewSync.test.ts`
- `src/features/canvas/hooks/useFocusFromUrl.test.tsx`
- `src/features/canvas/hooks/useCanvasMediaPaste.test.tsx`
- `src/features/canvas/chat/useMentionSearch.test.tsx`
- `src/features/collaboration/utils/copyText.test.ts`

### What is still low

Next by uncovered lines (non-UI): `FileSystemAdapter.ts` (83), `useAssistantUIAdapter.ts` (54),
`useLLMChat.ts` (53), `useSegmentDrag.ts` (53), `useCanvasEffects.ts` (53),
`server/src/collab/relay.ts` (52), `CollabClient.ts` (41). UI with 0% still needs component
tests: `AssistantUIChatPanel`, `DiagramCommandPalette`, `WorkspaceContent`, `NodeQuickActionsBar`,
`services/index.tsx`. Consider widening `coverage.include` in `vitest.config.ts` so
`npm run test:coverage` reports the whole app.

## Observations (no production code changed)

- `FileSystemAdapter.connect()` assigns `this.handle` before `saveHandleToIDB(handle)`. If that
  save throws, the method returns `false` but the adapter keeps the handle (so `folderName` is
  set and `isConnected` is true) and the permission monitor is never started. Likely a bug;
  left unchanged. A real browser clones the handle, so it would take a quota or IDB failure.
- `mapToolCallToAction` has a `get_tags` case that is unreachable: `get_tags` is neither a write
  nor a catalog-read tool, so `parseLLMResponse` logs and drops it before mapping.
- `parseMermaidToSteps` matches `->>?`, so a dashed arrow (`A-->>B`) yields the source name
  `a-`; it resolves no component (inferred from the regex, not asserted by a test). It also looks components up by name while `stepsToMermaid`
  writes aliases, so it does not round-trip its own output.

### Round 2

- Fixed (separate commit): `startFileSystemSync`'s flush toasted `filesystem.deleteFailed` twice
  for one failed delete, because the `deleteFailed` flag was checked again after the move loop
  without being reset.
- Not fixed, worth a look: `useCanvasMediaPaste` passes `blob.type` (not the clipboard item's
  `type`) to `rasterBlobToSvgMarkup` for a pasted screenshot. A browser that hands the blob over
  untyped under an `image/png` item would give the wrapper an empty MIME type.
- Not fixed: `getLastSyncedManifestFingerprint()` returns `""`, never `null`, before the first
  sync, so `handleRemoteTabWrite` treats any remote manifest as changed until a sync has run
  (a merge dialog may show on the first remote write). Probably intended, not documented.
- Not fixed: in `flushWorkspaceToConnectedFolder` a partial commit still records the manifest
  fingerprint and a sync success. The code says it is intentional; the user is told nothing.
