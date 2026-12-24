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

80% is **not** reached yet (about 860 more covered lines needed), so the ROADMAP item stays `[ ]`.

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

## Next steps toward 80%

`useFileSystemStorage.ts`, `fileSystemBoot.ts`, `llm/store.ts` `sendMessage`, `import-drawio.ts`
(`130-181`, `295-323`, `439-448`), `agent-bridge/handlers.ts`, and component tests for the 0%
canvas and workspace UI files. Consider widening `coverage.include` in `vitest.config.ts` so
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
