# ADR-0020 — One viewmode: `@structura/view`, the read-only canvas as a library, and the shells around it

**Status:** Accepted (plan steps 1 to 3 implemented; 4 and 5 open)

## Context

Other sites should be able to draw a Structura diagram without opening Structura: hand over the
Structura JSON (or text in a language that was compiled to it) and get the same picture the
editor draws. ADR-0018 left an in-process library out because the *editor* is a single page of
singletons. The *viewer* is a different case, and the project already has the beginning of one.

**There is already one viewmode.** `features/viewer/components/ViewerCanvas` takes a `Diagram` and
callbacks and is what every reading surface mounts:

| Surface | What it adds around `ViewerCanvas` |
| --- | --- |
| `/viewer` (`ViewerPage`, `SharedDiagramView`) | the URL payload, the store catalog, the share banner |
| `embed.html` (`EmbedPreview`) | a `postMessage` adapter: `STRUCTURA_LOAD_GRAPH` → props, clicks → `REVEAL` / `OPEN` |
| VSCode `vscode-opscr` | nothing of its own: it copies `dist-embed` and loads `embed.html` in a webview |

The requirement of this ADR is that it stays one: the Structura app, the VSCode plugin and a
partner site render with the **same component**, not three copies that drift.

### Spike: `ViewerCanvas` outside the app

A throwaway Vite entry and a jsdom test mounted `ViewerCanvas` with no app shell (no routes, no
i18n bootstrap, no element bootstrap). Findings:

1. **It builds and renders.** With a `Router` around it, it draws the ShopFlow seed
   (nodes, edges, labels). The dependency is real but small.
2. **It reaches 439 source files**, 226 in `features/canvas`, 97 in `features/diagram`. That is the
   whole editor: all of `diagram.store` and its 20 slices, `features/collaboration` (17 files),
   `infrastructure/persistence`, `features/plugins`, `features/languages`, `features/integrations`,
   `PanelRail`, `useTheme` and a Monaco editor. The entry chunk is small (242 kB) but the build emits
   110 chunks, 17 MB, with Monaco's `editor.api` at 3.6 MB.
3. **The imports that drag it in are few and specific** (shortest import chain per module):

   | Pulled in | Through |
   | --- | --- |
   | `collaboration` | `canvas/core` → `DiagramSurface` → `edges/EditableEdge` → `CollabEdgeHighlight` |
   | Monaco, `languages`, `plugins` | `canvas/flow` barrel → `FlowPanel` → `MermaidImportDialog` (an *editor* dialog, imported by the *reader's* flow code) |
   | whole `diagram.store`, `integrations` | `canvas/focus/frameDiagram` → `diagram.store` → `services.slice` |
   | `persistence` | `ViewerLegendOverlay` → `kvStorage` |
   | `useTheme`, i18n | `FlowRecorderPanel` → `JsonField`; `CanvasSearch` → `element.registry` → `i18n` |
   | a second panel system | `ViewerSidePanels` → `components/PanelRail` |

   Every chain is a barrel or a shared module that mixes reader and editor code. None is the
   renderer itself.
4. **Three things are not isolated, and they are the real work:**
   - **The router.** Without a `Router`, `useNavigate` throws (`Badges.tsx`, `useCanvasController`,
     `DiagramLinkField`). `embed.html` hides this behind a `MemoryRouter`.
   - **Global state.** Mounting the viewer left the **editor's** store holding 4 seeded diagrams. Two
     viewers on one page share `focusTrail.store`, `canvas-preferences.store`, `catalogUi.store` and
     the icon store. A host page would see its own tabs' state and other viewers' state mix.
   - **CSS and portals.** 163 canvas files carry Tailwind classes, and 18 use portals or Radix
     overlays. Tailwind's preflight leaks into the host, and a portal mounts on `document.body`,
     outside any container the library owns.
   Not measured: i18n without Structura's own init (the test setup initialises it) and a real
   browser (the extension was not connected).

So the viewer is close to a library, and what is missing is **isolation**, not a rewrite.

## Decision

**1. One viewmode, in one package: `@structura/view`.** The read-only canvas moves behind a single
public entry point, `ViewerCanvas` and what it needs, and every reading surface mounts that entry:
the app's `/viewer`, the embed, and a partner site. No second component mounts a read-only canvas.
The entry is data in, callbacks out, no custom node or edge types:

```ts
<StructuraView
  diagram={json}                 // Structura Diagram JSON, laid out
  catalog={…}                    // optional: names the diagram shows but does not hold
  theme="light" | "dark"
  flowId={…}  fit={…}  searchable
  onElementClick  onElementDoubleClick  onNavigate  onReady
/>
mount(element, props) → { update(props), destroy() }     // vanilla; React is bundled
```

It is deliberately smaller than React Flow's surface. Extensibility belongs to the diagram's
content (element packs, catalogs), never to the renderer.

**2. The shells become adapters over it.** `EmbedPreview` shrinks to the `postMessage` adapter it
already is. The `STRUCTURA_*` protocol is **frozen and versioned**: VSCode keeps loading `embed.html`
unchanged and only receives viewer improvements. `/viewer` consumes `@structura/view` like any
other host. The embed *editor* and the in-app editor are out of scope.

**3. Isolation is done in the library, not in its hosts.** Required before the package ships:

- **No router.** Navigation is a callback (`onNavigate`) with a no-op default; the three
  `useNavigate` callers read it from a context the viewer provides. `MemoryRouter` is removed.
- **State per instance.** The stores a viewer touches (focus trail, preferences, catalog UI, icons)
  become instance-scoped (a provider with a store factory) inside the viewer, and the viewer never
  reads or hydrates `diagram.store`. A second viewer on the page does not see the first.
- **i18n per instance.** An isolated i18next instance with `en` and `pt-BR` bundled; the host's i18n
  is neither read nor replaced.
- **CSS in a Shadow DOM**, with the portal container of every overlay pointed inside it. The CSS is
  compiled once with the library; Tailwind's preflight does not reach the host.
- **No editor code on the reader's path.** The chains above are cut at the barrel: reader flow code
  stops importing `FlowPanel` / `MermaidImportDialog`, `EditableEdge` stops importing collaboration
  for the viewer's edge, and `frameDiagram` takes the diagram it frames instead of the store. Monaco,
  collaboration, persistence, `languages` and `plugins` are not reachable from `@structura/view`.
- **Icons on demand.** The icon catalog loads per icon, or as a subset the diagram uses, never whole.

**4. A guard keeps it one viewmode.** A test in the style of `singleEngine.guard.test.ts` fails when
a module outside `@structura/view` mounts a read-only canvas, or when `@structura/view` reaches a
forbidden module (collaboration, persistence, plugins, languages, Monaco, `diagram.store`). The
existing `viewer-*.test.tsx` suites run against the public entry, so the same tests cover the app, the
embed and the library, and `editor-viewer-render-parity.cy.ts` gains a library-vs-`/viewer` case.

**5. Text languages compile; the browser only reads JSON.** Mermaid, CALM, opscr and ArchiMate are
contributions that run on the plugin runtime (`api.layout.place`, registries). That runtime is not
brought into `@structura/view`. A separate **compile** step turns text into positioned Structura JSON:

```sh
structura compile arch.calm.json --lang calm -o arch.structura.json
structura compile --plugin opscr --plugin calm --plugin archimate …    # the languages built in
```

A site passes the JSON, or runs the compile in its own build. Which languages ship is chosen when the
compiler is built, reusing `STRUCTURA_BUNDLED_PLUGINS` / `tools/build-with-plugins.mjs`. Whether the
plugin runtime can run in Node, or needs a headless browser, is a **spike of its own** (it is the
largest unknown left); until it passes, the compile is promised only for languages whose `parse` and
the layout engine run without the app.

**6. The iframe stays for the editable embed and for isolation by default.** `structura-embed`
(ADR-0018) keeps its role for editing and for hosts that want a frame boundary. A host that wants to
read, not edit, can use either: the same viewmode, mounted in a frame or in the page.

**Not decided here.** The editor in process (ADR-0018 stands); the packaging and publishing of the
embed's static assets and the runtime-versus-build-time origin allow-list (the embed's
`VITE_EMBED_ALLOWED_ORIGINS` blocks a prebuilt, shared artifact: it needs its own ADR, probably a token
handshake plus `frame-ancestors`); a runtime scope that loads plugins into the embed.

## Consequences

- (+) One viewer for the app, VSCode and partner sites: a fix or a feature lands once. The guard makes
  a second copy fail CI instead of appearing slowly.
- (+) The embed protocol and the VSCode extension do not change. They gain from the work.
- (+) The cuts the spike found are overdue on their own: a reader's code that imports an editor dialog,
  and a viewer that hydrates the editor's store, are bugs in the app today, not only costs of a library.
- (+) The browser bundle stays small by construction: JSON in, no plugin runtime, no Monaco, no ELK
  (the diagram arrives laid out).
- (−) **The public surface is a five-year promise.** `StructuraView`'s props and the `Diagram` JSON
  become a contract to third parties. The diagram schema already has a version and migrations; the
  props get their own semver, additions minor, removals major, as the plugin API and host API do.
- (−) **Instance-scoped state is a real refactor** of stores the editor also uses. It must not touch the
  editor's hot path (`docs/concepts/canvas-hot-path.md`); the editor keeps its singletons, the viewer
  gets the factory. Where one module serves both, the module takes a store as input.
- (−) **Shadow DOM and portals** cost effort in every overlay of the viewer (tooltips, popovers, the
  search), and Radix portals need a container. This is the likeliest source of visual regressions;
  the parity test is the answer.
- (−) **Two ways to render the same diagram** (in a frame, in the page) exist for a while and must stay
  identical; that is why there is one component.
- (−) **The compile step is unproven** (see decision 5). If the plugin runtime cannot leave the browser,
  text languages reach a partner site only through the JSON an author exported from Structura.

## Plan, in order

1. Cut the reader's dependency chains above, in the app, behind the existing tests (no new package yet).
2. Router-free and instance-scoped viewer; i18n instance; the guard test.
3. Package `@structura/view` (React and `mount`), Shadow DOM CSS, icons on demand; `/viewer` and
   `EmbedPreview` move onto it; the parity case.
4. Compile spike (plugin runtime in Node), then the `structura compile` CLI.
5. A separate ADR for distributing the embed and its origins.

## Outcome of plan steps 1 and 2

Done in the app, behind the existing tests (`openspec/changes/viewer-library-isolation`):

- The viewer reaches none of collaboration, persistence, plugins, languages, Monaco, the router or
  `diagram.store`, and `viewer-isolation.guard.test.ts` fails the suite if one comes back. It
  reaches 265 source files (465 when the guard was written, 439 in the spike) and, built alone, is 7
  chunks and 1.2 MB with no Monaco or ELK module (110 chunks and 17 MB in the spike).
- The cuts were contexts that default to nothing and that the editor provides above its routes
  (`EditorCanvasProviders`), and the shared canvas, edges and inspector ask them instead of
  importing. The `STRUCTURA_*` protocol and the VSCode extension did not change; a test records what
  the preview posts back for the extension's message sequence.
- A viewer mounts with no router and leaves the editor's store untouched (`viewer-bare.test.tsx`).

Per-viewer state is done too: the focus trail, the shared reveal and the references request are
scoped stores (`canvas/state/scopedStore.tsx`) that `ViewerCanvas` provides and the editor leaves on
its singletons, and the selection store left the viewer's graph.

The viewer's language is its own too: an i18next instance per viewer, `en` and `pt-BR` bundled, set by
a `locale` prop; the theme is a prop and a context, not the page's `useTheme`.

## Outcome of plan step 3

`@structura/view` exists (`packages/structura-view`, `src/view`, `npm run build:view`):

- `StructuraView` (React, React external) and `mount` (plain JS, React bundled) are one component, the
  `ViewerCanvas` the app and the VSCode preview already mount, drawn inside a Shadow DOM with its own
  compiled CSS and its overlays in the shadow root. Built and mounted in Chrome: the ShopFlow container
  diagram draws (38 nodes, 39 edges), light and dark, and the host page's styles are untouched.
- The guard covers the library's entry as well as `ViewerCanvas`: the canvas plus the element and cloud
  registrations it draws with reaches no collaboration, persistence, plugin, language, Monaco,
  router, app-i18n or `diagram.store` module (403 source files).
- Cuts that step needed: the element descriptors read the app's translator through a facade the app
  binds (`lib/i18n/appI18n`), presence per node and the JSON editor come from contexts (the editor
  provides Monaco, the viewer gets plain text), node actions go through the panel source, and the
  clipboard's SVG extractor no longer drags in the export service.
- Size: `index.js` is 1.4 MB (about 350 kB gzipped) with the two locale bundles in it; the cloud icon
  sets and each Lucide icon are separate chunks loaded on use, so `dist/` holds thousands of small
  files. Per-icon chunks for the cloud sets, and a subset locale bundle, are later optimisations.

Also in place before merge: the viewer checks the diagram's shape and turns a throwing render into
`onError` and a message; a browser smoke test of the built package runs in CI (`view-package`); the
font is the host's (`fontFamily`). Size was profiled and not reduced further, see the change's
`tasks.md` G.10.

Left open: `/viewer` and `EmbedPreview` still mount `ViewerCanvas` directly rather than `StructuraView`
(the viewmode is one either way; wrapping the app's own viewer in a Shadow DOM buys it nothing, and
the VSCode webview needs no isolation); publishing the package; the compile step (4) and the embed
distribution ADR (5).
