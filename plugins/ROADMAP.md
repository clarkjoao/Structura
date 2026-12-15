# Plugins: what is open

Notes for the next session. What is built is in each plugin's `README.md` and in `CHANGELOG.md`;
this file is what is **not** done, what was decided, and how to test a plugin live. Last updated at
the end of the session that added the ArchiMate plugin and the CALM pane.

## ArchiMate (`structura-plugin-archimate`)

Built: the ArchiMate 3.2 element types as a catalog family (a category per layer), a language for the
Open Group **Model Exchange File Format** (import, export, validate, guide), and a pane (view and layer
settings, the XML in the host's editor).

Open, in the order worth doing:

1. **Test with a real file exported by Archi** (File > Export > Model to Open Exchange File). Everything so
   far ran on an XML written from the spec, never on Archi's output. Archi's own `.archimate` is a different,
   tool-specific format and is not read.
2. **Notation shapes** (`registerShape`, API 1.17): the elements are catalog cards with an icon and the
   layer's colour, not ArchiMate's symbols (rounded service, 3-D node, folded-corner artifact, process
   arrow, value ellipse…). Start with the ~12 most used. The icons are original line drawings.
3. **"Patterns" / viewpoints**: the request mentioned ArchiMate "patterns"; it was never pinned down. ArchiMate
   viewpoints (Layered, Application Cooperation, Technology Usage…) are the likeliest reading: a viewpoint
   would be a preset of layers and element types for the pane's settings.
4. **Validation**: well-formed XML and what the plugin can draw only. Not done: the XSD
   (`archimate3_Model.xsd` / `archimate3_Diagram.xsd`) and ArchiMate's relationship rules (which relationship is
   allowed between which element types, Appendix B of the spec). The rules are the larger win.
5. **Not drawn yet**: junctions (And/Or), relationships of relationships, nesting of nodes inside a view (a
   panel could hold them), views other than the one chosen, element properties and `access` types.
6. **A CALM → ArchiMate conversion** (CALM Hub's "EA layers" lens: node types to ArchiMate layers, `connects`
   to serving/access, `composed-of` to composition, `deployed-in` to assignment). It was built in the CALM
   plugin and **removed on purpose**: CALM has no ArchiMate marker and ArchiMate has its own format. If wanted,
   it is a converter, not a lens of either plugin.
7. Small: the catalog search for "archimate" finds nothing (a search for "actor" finds the element); the card
   shows the layer as its label, not the element's name; layer descriptions are generated, not translated.

Lessons that cost a debug round (keep):

- A pack's element **types are its categories** (`<pluginId>/<category>`); the service is `cloudServiceId` on
  the component. `<pluginId>/<element>` is "can't draw this type".
- `concepts` on a pack service is a **closed list** of the host's (`queue`, `database`, …); use `searchKeys`.
- The unit tests do not run the host's pack validation. Only a live run showed both. A contract test against
  the host's `parsePack` would catch it.
- The pane recognises an imported file **by the names it drew**, only the **last** import (plugin storage,
  key `last-import`). Renaming elements, or importing a second file first, falls back to the lossy export.

## CALM (`structura-plugin-calm`)

Built: a language (import, export, validate, guide), a pane (JSON, problems, Reload/Apply), and **Context**:
the same JSON as a C4 view (Context C1, Container C2, Component C3, with a scope), offered only when the JSON
has what the level reads. CALM has **no marker in the JSON** for the C4 or the EA-layers extensions (they are
CALM Hub lenses over an unchanged architecture), so the content decides.

Open:

1. **Flows are lost** when a view redraws the diagram (a view draws none) and `applyChanges` cannot write
   flows. The pane warns; the undo of a switch was never tested.
2. **Relationships through skipped nodes** (a load balancer is a `network`, skipped by the C4 mapping) are not
   lifted, so the website has no arrow to the service in C2 of the conference example.
3. **C4 Deployment view** (`deployed-in`) and a custom `c4-mapping` convention are not read.
4. **Round trip loses types** because the plugin API snapshot has no `flowShape`: a drawn database returns as a
   `service`, a data asset too, and `ecosystem` returns as `system`. Fix = a `flowShape` on
   `PluginComponentSnapshot` (an API 1.29, additive). The host also **drops `technology` on a `process-node`**.
5. The implicit system is named "System" in every language; controls, interfaces, metadata and ADRs are not
   drawn (the pane keeps them only while it shows an imported JSON).
6. Small: "1 problems" (plural) in both panes; Monaco flags the `$schema` URL with a warning (the editor trying
   to resolve it, not the plugin).

## Plugin API

- **1.28.0** (a panel's own `domain`) is built and documented (`docs/guides/plugin-api.md`); **not announced**.
- 1.29 candidates: `flowShape` on the component snapshot (above); `applyChanges` writing flows; `technology`
  kept on a `process-node`.

## opscr (`structura-plugin-opscr`)

- `opscr-visual-layer` task 6.1 is open (see its OpenSpec change).
- CI needs `OPSCR_REPO_TOKEN`; without it (a fork) the job only says so. Its tests need opscr from its private
  repository; they were run locally once this session.

## How to test a plugin live (the recipe)

1. `cd plugins/<plugin> && npm install --legacy-peer-deps && npm run build` (also `npm run typecheck`, `npm test`).
2. Start the app with the plugin **built in**, from the repo root:
   `STRUCTURA_BUNDLED_PLUGINS=structura-plugin-<name> npx vite --port 8080 --strictPort`. Rebuild the plugin
   **and restart vite** to pick up a new `dist/plugin.js`. Free the port with
   `lsof -tiTCP:8080 -sTCP:LISTEN | xargs -r kill`. After a restart the first load can 504 on
   `elkjs` ("ELK worker unavailable", `importer-failed`): restart with `--force` and wait a few seconds.
   An uploaded copy of a plugin that is also built in is refused ("already installed").
3. Drive it with Playwright (`channel: "chrome"`, headless) and the MCP `Bridge` (`mcp/dist/bridge.js`):
   `new Bridge({ port, token, appUrl: "http://localhost:8080/workspace", version })`, `await bridge.start()`,
   open `bridge.pairingUrl`, wait until `bridge.connected` and ~5 s more for plugins to activate. Then
   `bridge.call("languages.list" | "languages.validate" | "diagrams.render" | "diagrams.screenshot" |
"diagrams.export", …)`; a plugin language id is `<pluginId>:<id>` (`structura-plugin-calm:calm`).
4. The pane toggle is a button named after the pane (`getByRole("button", { name: /calm/i })`). To type into
   the Monaco editor paste through the clipboard (`context.grantPermissions(["clipboard-read",
"clipboard-write"])`, `navigator.clipboard.writeText`, `Meta+A`, `Meta+V`): typing fights its auto-closing.
5. `diagrams.screenshot` frames the whole diagram; a page screenshot hides it behind the pane.
6. Gates before a commit: `npm run plugins:sync-check`, `npx prettier --check plugins`, `npx eslint plugins/<plugin>`,
   the plugin's own `typecheck` and `test`, and the root `npx tsc --noEmit` when host files changed.
