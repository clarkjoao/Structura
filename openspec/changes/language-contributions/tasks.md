# Tasks

How to use this file: A first (contract, everything depends on it). B and C can then run in
parallel (disjoint files). D needs C. E last. Read ADR-0015, `design.md` and
`specs/language-contributions/spec.md` first. Every block ends with `npm run typecheck`,
`npm run lint`, `npm run test`, `npm run cycles:check` and `npm run format:check` green. Never use
`any`; every string in both `en.json` and `pt-BR.json`. No existing test file changes in B and C
except its imports — that is the "no behaviour change" proof.

## A. Contract, registry, service

- [x] A.1 `src/features/languages/language.types.ts`: `LanguageContribution`, `LanguageProblem`, severities, `LanguageSummary` (design §1); types imported from `features/plugins/plugin.types` only
- [x] A.2 `registry.ts`: register / unregister / get / all / subscribe with the validation of design §2. Verify: `registry.test.ts` (duplicate, bad id, empty extensions, missing detect/validate/guide, registry unchanged after a failure)
- [x] A.3 `service.ts`: `listLanguages`, `detectLanguage` (built-ins first, then registration order), `validateText` (`LANG_UNKNOWN`, `LANG_VALIDATE_FAILED`, never throws), `readGuide`, `importText` (validate first, then the plugin import run path, one undo step). Verify: `service.test.ts` for each scenario of the spec's first four requirements
- [x] A.4 `bootstrap.ts` registered from the app bootstrap next to the kinds; a guard test that the registry is never read at module scope (reuse the pattern of `registry-snapshot.guard.test.ts`)

## B. Mermaid as a built-in language (needs A)

- [x] B.1 `languages/mermaid/header.ts`: `readMermaidHeader` moved from `guided.mermaid.parse.ts#isMermaid`, widened to `sequenceDiagram`; `isMermaid` stays as a wrapper with the guided header set. Verify: the existing `isMermaid` tests unchanged and green; `header.test.ts` for the new header
- [x] B.2 `languages/mermaid/validate.ts` with the code table (`MMD_EMPTY`, `MMD_UNKNOWN_HEADER`, `MMD_NOT_A_GRAPH`, `MMD_FLOWCHART_*`, `MMD_SEQUENCE_*`), messages and hints in i18n. Verify: `validate.test.ts`, one case per code with its line
- [x] B.3 `languages/mermaid/index.ts`: the contribution (`detect`, `validate`, `guide` = `guide.md?raw`; no `parse`/`serialize`, see design §3) and `MERMAID_LANGUAGE_ID` + `isMermaidLanguage`. Verify: `importText("mermaid", …)` returns `cannot-parse`
- [x] B.4 `guide.ts` (a string constant, no `?raw` import): supported headers, what each becomes, limits, two examples (English)

## C. Surfaces (needs A; B.3 for the Mermaid entries)

- [x] C.1 Guided recognition reads the shared `readMermaidHeader` (design §3; `isMermaid` restricted to the guided headers). Verify: the guided Mermaid interchange tests unchanged and green; `isMermaid("sequenceDiagram…")` stays false
- [x] C.2 `MermaidImportDialog.tsx`: errors from `validateText`, mapped to its existing messages; builds unchanged. Verify: its tests unchanged and green
- [x] C.3 `io-registry.ts` / `use-plugin-contributions.ts`: plugin languages with `parse` / `serialize` appear as importer / exporter entries (`language:<id>`); same-extension warning. Verify: `io-registry.test.ts`
- [x] C.4 Dropped: the Mermaid export stays on the `"mermaid"` format (design §3, no `serialize` until the vocabulary carries flows)

## D. Plugin API and opscr (needs C)

- [x] D.1 `plugin.types.ts`: `registerLanguage`, capability `languages:register`, `STRUCTURA_PLUGIN_API_VERSION = "1.23.0"`; `plugin-api.ts` prefixes the id with the plugin id, warns when undeclared, unregisters on disable. Verify: `plugin-registry.test.ts`, `manifest-validation.test.ts`, a disable scenario
- [ ] D.2 `npm run sync-types` in the plugins (done: the four plugins synced); the plugins still typecheck — not run here: no plugin has `node_modules` in this checkout
- [ ] D.3 (written, not run: the `opscr` package is not installed here) opscr plugin: one `registerLanguage` (design §6); `manifest.json` capability and API `^1.23.0`. Verify: plugin `npm test` and `npm run typecheck`; a test that the language import equals the old importer's result on the fixtures; `validate` maps a known diagnostic to `OPSCR_*` with its line
- [x] D.4 Guard: `language-plugins-out-of-host.guard.test.ts` replaces `opscr-out-of-host.guard.test.ts` (design §7), keeping both old assertions

## E. Docs and checks

- [ ] E.1 (done except the ADR status, left Proposed for review) `AGENTS.md`: the opscr hard rule becomes "language plugins live in their plugins"; `docs/architecture/extension-points.md` gains the language contribution; ADR-0015 to Accepted in its file and the index; `CHANGELOG.md`
- [x] E.2 `docs/guides/`: a short "adding a language" guide (contract, codes, guide text, the guard)
- [ ] E.3 Manual check in `npm run dev`: paste a swimlane on a journey; import and export Mermaid flows; with the opscr plugin, import and export a manifest and see it in both menus; disable the plugin and see it gone. Describe in the PR
- [x] E.4 `npm run build` and `npm run build:embed`
