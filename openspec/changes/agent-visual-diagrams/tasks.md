# Tasks

## C. Catalog first

- [x] C.1 `c4.ts`: read `$sprite`; map an element by sprite, then by technology, onto the catalog (not `Person`), with a warning per mapping. Verify: c4 tests (Lambda maps, React stays, Person stays, sprite wins)
- [x] C.2 Catalog gaps: GCP Pub/Sub, Cloud Functions, Firestore, Memorystore (icon or alias). A test resolves every service name the skill's templates and icon reference use
- [x] C.3 Guide: C4 section documents the mapping. Skill: prefer catalog technologies, assume AWS when unspecified

## A. Guided targets

- [ ] A.1 Protocol (`kind` on render and validate) in app and `mcp/`, `sync-protocol`. Verify: protocol-sync test
- [ ] A.2 Handler: create diagram of the kind / use target's kind, `buildKindText` → errors as problems, `applyKindTextBuild` as one undo step; validate with a kind builds against a scratch diagram. Verify: bridge e2e test renders a `swimlane-beta` into a new guided diagram; errors create nothing
- [ ] A.3 MCP tool schemas and descriptions; skill: value stream / process views use `kind: "guided"`, template in `references/views.md`

## B. Meaningful panels

- [ ] B.1 `BoundaryType` + `bounded-context`, `isBoundaryType`; appearance, legend, inspector, i18n en/pt-BR, `llm/tools.ts`. Verify: boundary and legend tests
- [ ] B.2 Plugin API 1.27: `boundaryType` on component input; import graph keeps it on panels when valid; snapshot exposes it; sync plugins. Verify: import-graph and snapshot tests
- [ ] B.3 Mermaid: C4 boundary type argument and boundary kinds; `architecture-beta` group icon types. Verify: c4 and architecture tests (scenarios of the spec)
- [ ] B.4 Skill: Context Map and Quanta views with templates; guide examples guarded by `skill-templates.test.ts`

## D. Agent icons

- [ ] D.1 Protocol `icons.add`; handler with size cap, `sanitizeSvg`, add-only by case-insensitive name. Verify: handler tests (script stripped, name taken, too large, unsanitizable)
- [ ] D.2 `ImportContext.resolveIcon`; `icon:<name>` in `architecture-beta` and C4 `$sprite` sets `customIconId`; `MMD_ICON_UNKNOWN`. Verify: architecture and c4 tests
- [ ] D.3 MCP tool `structura_add_icon`; skill: when to add an icon (an organisation's own system with no catalog service)

## E. Docs and checks

- [ ] E.1 ADR-0017 (Proposed), `docs/guides/ai-agents.md`, `extension-points.md`, CHANGELOG
- [ ] E.2 Full gates: typecheck, lint, prettier, tests, build; `mcp` build and tests
- [ ] E.3 Live check through the MCP: redraw the saga brief (containers on AWS, a value stream as guided, a context map, quanta, one custom icon) and look at each screenshot
