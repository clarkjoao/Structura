# Extension Points

The inventory of everywhere Structura is — or must become — extensible. This
is the master list the plugin system will formalize; the philosophy and
sequencing live in
[architecture/plugin-system-preparation.md](../architecture/plugin-system-preparation.md).

For plugin authors: what each plugin API version added, how `apiVersion` ranges work and what 1.28.0
changes are in [guides/plugin-api.md](../guides/plugin-api.md).

**Status legend:**
🟢 registry exists today · 🟡 seam exists, no registry · 🔴 hardcoded, needs design

| Extension point | Status | Where today | Notes |
| --- | --- | --- | --- |
| Node types (canvas) | 🟢 | `canvas/nodes/node-types/registry.ts` (`registerDescriptor`) | Plugin render descriptors only. Built-ins resolve through the element registry ([ADR-0010](../adr/0010-element-registry.md)). |
| Node types (domain) | 🟢 | `features/elements` (`ElementDescriptor` / `elementRegistry`, `CloudFamilyDefinition`) | **Resolved.** Single owner for structural, C4, and cloud families. See [element-registry.md](element-registry.md). `NODE_TYPE_REGISTRY` is plugins-only; unknown types → `unknown`. |
| Edge types | 🔴 | single `EditableEdge` renderer | Blocked on edge redesign; design `EdgeTypeDescriptor` there. |
| Cloud providers / catalogs | 🟢 | `features/elements/packs/<id>/pack.json` → `registerElementPack` → `registerCloudFamily` | AWS/GCP/Azure/Kubernetes/OSS are element packs (data in JSON, a small TS adapter for icons/export). A new family, category, service or shape is a JSON edit; see [element-registry.md#element-packs](element-registry.md#element-packs). |
| Plugin UI kit | 🟢 | `features/plugins/ui-kit` → `api.ui.*` and the `__STRUCTURA_UI__` global (`@structura/ui`) | API 1.18: host components behind stable props (Button, Field, Select, Tabs, Card, …), so plugin UI matches the design system without relying on host Tailwind classes. |
| Element packs (plugins) | 🟢 | Plugin capability `canvas:elements` | `registerElementPack` / `registerShape` (API 1.17): same format as the built-in packs; types `<pluginId>/<id>`, offered in the palette, catalog, search and assistant, removed on deactivate. |
| Storage backends | 🟢 | `IStoragePort` adapters | Add adapters, never bypass the port. |
| AI providers | 🟡 | `features/llm/providers/*` | Common call shape exists; needs a formal provider registry + capability flags. |
| Importers / Exporters | 🟢 | Plugin capability `io:importers`, `io:exporters` | Registry via `registerImporter`/`registerExporter`. Since API 1.14, `registerWorkspaceImporter` adds an entry to the workspace home's Import that sets a whole source up (it may `createFolder`, `createDiagram` in a folder, and move a picked folder to a new binding id with `files.move`); the host opens the diagram it names and, if asked, the plugin's own document pane. |
| Text languages | 🟢 | Plugin capability `languages:register` (API 1.23); built-ins from `features/languages/bootstrap.ts` | One `LanguageContribution` (`detect`, `validate` with coded and located problems, optional `parse`/`serialize`, a Markdown `guide` for agents) through `features/languages/registry.ts`, the same for built-ins and plugins ([ADR-0015](../adr/0015-languages-as-contributions.md)). A plugin language with `parse`/`serialize` is offered in the import/export menus as `language:<id>`. The host names no language: `features/languages/service.ts` (`listLanguages`, `detectLanguage`, `validateText`, `readGuide`, `importText`) is the entry for agent surfaces. Mermaid is built in with `detect`, `validate`, `guide`, `parse` (flowcharts with their shapes, API 1.24; sequence diagrams with their flow, API 1.25; `architecture-beta`, C4 and `erDiagram`, API 1.26 adding table columns and connection technology; API 1.27 adding `boundaryType` on panels, `iconId` with `ImportContext.resolveIcon` for library icons, and C4 elements drawn as catalog services by technology, [ADR-0017](../adr/0017-typed-catalog-first-agent-diagrams.md)) and `serialize` (flows as `sequenceDiagram`s); `stateDiagram`, `classDiagram` and `block-beta` are read with the same vocabulary, no new field. API 1.25 gives plugins flows: `DiagramSnapshot.flows`, connection `interaction`/`kind`, and `ImportResult.flows` over keyed connections. Text a language can parse is imported when pasted on the canvas (after the diagram's kind) and from the Import modal (Mermaid). |
| Host API | 🟢 | `features/host-api/` (contract in `protocol.ts`, `HOST_API_VERSION`); transports: `direct` (in-process), the agent bridge (WebSocket, [ADR-0016](../adr/0016-agent-bridge.md)), the editable embed (`postMessage`) | One typed request/response contract — languages (`list`, `guide`, `validate`), diagrams (`list`, `get`, `render`, `export`, `screenshot`), `icons.add` — served by the same handlers on every transport, with session scopes (`read`, `draw`, `icons`, `screenshot`; `forbidden` outside them), its own semver, and `render` that can leave what it drew as a proposal with Keep / Discard (a user setting can force it). The in-app chat is a client of it (`features/llm/agent/`), and `structura-mcp` is a thin façade over the WebSocket transport ([ADR-0018](../adr/0018-host-api-one-contract-many-transports.md)). The editable embed serves it only to origins listed with scopes in `VITE_EMBED_ALLOWED_ORIGINS` (`docs/guides/embedding.md`). |
| Export cell builders | 🔴 | `lib/export-core` (neutral IR + `cell-builders.ts` `kind` switch), shared with the LeanIX plugin via **versioned sync, not direct import** | Single source of truth for draw.io generation across app + plugins ([ADR-0009](../adr/0009-export-core-sharing.md)). The plugin cannot import the host (no path mapping, no workspaces, IIFE bundle isolates it), so `plugins/.../scripts/sync-shared.mjs` copies `export-core/**` into `plugins/.../src/generated/export-core/` and `npm run plugins:sync-check` guards drift in CI. Still a `kind` switch; should become per-node-type contributions paired with element descriptors. |
| opscr projection | 🟢 | `plugins/structura-plugin-opscr/src/opscr-mapping` (opscr workspace → technical view + layout graph) | Owned by the opscr plugin, not the app (a language plugin, ADR-0015); the VSCode extension copies it from the plugin (`sync-shared`). The app reaches neither it nor `opscr`: the plugin uses the plugin API (`api.layout` included) and the extension the embed protocol. Provider → catalog service is a table pinned to the host's catalogs by the plugin's tests. See [its README](../../plugins/structura-plugin-opscr/src/opscr-mapping/README.md). |
| Commands | 🔴 | ad-hoc store action calls from UI | Prerequisite for toolbar/menu/shortcut/palette/MCP extensibility. Needs its own spec. |
| Toolbar actions | 🟢 | Plugin `canvas-toolbar` slot | Plugins register buttons via `ui:panels` capability with `slot: "canvas-toolbar"`. |
| Context menus | 🔴 | hardcoded menus | Same: command contributions with context predicates. |
| Inspector panels / property editors | 🟢 | Plugin `element-inspector` slot | Plugins add sections to element inspector via `ui:panels` capability. |
| Toast notifications | 🟢 | Plugin `ui:overlays` capability | Plugins call `api.overlay.showToast()` to display toasts. |
| Modal dialogs | 🟢 | Plugin `ui:overlays` capability | Plugins call `api.overlay.openModal()` to open modals. |
| Versions (branches) | 🟢 | Plugin `api.versions` (API 1.14, `diagram:read` / `diagram:write`) | A plugin upserts Versions by `key` (whole content against the base, owned by the plugin), lists them with their conflicts, activates one, and receives the user's merge / rename / delete / status / create through `onAction` (`features/plugins/version-actions.ts`). `getDiagram` returns the active Version applied, `{ base: true }` the base. |
| Element picker / palette entries | 🟡 | `features/elements` palette + family tabs | Largely derived from the element / cloud-family registries; remaining hardcoded chrome can become contributions. |
| Validators | 🟡 | `validate-diagram.ts` (interchange); per kind: `DiagramKindDescriptor.conforms` / `checks` | Kind-level conformance and quiet checks exist ([ADR-0014](../adr/0014-diagram-kinds.md)); diagram-wide validators outside a kind do not. |
| Templates / patterns | 🟡 | `ElementPreset` store, `lib/catalogs/patterns/` | User presets are runtime data; built-in patterns should become contributions. |
| Diagram types (kinds) | 🟡 | `features/diagram-kinds` (`DiagramKindDescriptor`, `registerDiagramKind`, `resolveKindPolicy`) | A kind = metadata over an ordinary diagram: palette, conformance, creation template, derivation, arrangement, checks, commands, interaction policy. Built-in `guided` registers through it; plugin exposure is a follow-up. See [ADR-0014](../adr/0014-diagram-kinds.md). |
| Layout providers | 🔴 | `layout/layoutEngine.ts` (`layout()`) + `layout/applyLayoutResult.ts` | One engine and one applicator, shared by all four consumers: `hooks/useAutoLayout` (toolbar button), `hooks/usePanelChildLayout` ("Organize children"), `llm/apply-diagram-patch.ts` and `layout/layoutScopedNodes.ts` (mermaid/draw.io import, via `FlowPanel`). Plugins reach the same engine through `api.layout.arrange` (API 1.19, `features/plugins/plugin-layout.ts`: a plain graph in, boxes relative to the parent out) and the canvas's whole placement through `api.layout.place` (API 1.21, `features/plugins/plugin-place.ts`: an importer graph in, sized and placed as the Arrange or the automatic mode would; the embed's `STRUCTURA_PLACE` is the same for the VSCode extension), so no plugin bundles an engine or a placement of its own. The contract is single; what is still missing is a *registry* — `layout()` hardcodes ELK, so an alternative algorithm per selection or diagram profile has nowhere to register. A kind may bring its own arrangement (`DiagramKindDescriptor.arrange`, run by the kind watcher on the shared ELK ordering). |
| Themes | 🔴 | Tailwind + CSS vars | Low priority; CSS-variable theming is nearly sufficient. |
| Sidebar views | 🔴 | page-level composition | Wait for real demand before designing. |
| MCP providers | 🔴 | none | Must be built on the command system + patch contract, never raw store access. |
| Keyboard shortcuts | 🟡 | `canvas/hooks/keyboard`, `lib/keyboard-*` | Centralized handling exists; binding table should key off command ids. |

## Rules for extension-point design

1. **Contribution = data + functions, no classes.** Follow
   `NodeTypeDescriptor`: a plain object with declarative fields and pure
   builder functions.
2. **Registries validate at registration** (duplicate ids, invariants like
   the catch-all ordering) and fail loudly.
3. **Every extension point pairs a contract with a context object** (like
   `NodeBuildContext`): contributions read from context, never import
   internals.
4. **Core behavior must not degrade when zero contributions are registered.**
   Built-ins register through the same mechanism as future plugins
   (dogfooding is the test that the contract is sufficient).
5. **New extension points require a spec** — they are five-year commitments;
   propose one via [OpenSpec](../../openspec/) (`/opsx:propose`).
