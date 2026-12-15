# Structura Plugins

Central repository for all Structura plugins.

## Structure

```
plugins/
├── examples/           # Simple JavaScript plugins (no build required)
│   ├── console-log/    # Diagram change logger + keyboard shortcuts
│   └── mermaid-import/ # Mermaid flowchart importer
├── structura-plugin-example-ui/  # React/TypeScript plugin example
├── structura-plugin-calm/        # FINOS CALM architectures: import, export, validate
├── ROADMAP.md                    # what is open in the plugins, and how to test one live
├── structura-plugin-archimate/   # ArchiMate elements by layer, and the Open Group exchange format
├── structura-plugin-leanix/      # LeanIX integration (export diagrams to LeanIX)
├── structura-plugin-opscr/       # opscr manifests importer (needs a local opscr: see its README)
└── README.md           # This file
```

## Quick Start

### Simple JavaScript Plugins

Plugins in `examples/` are plain JavaScript files — no build step needed. Just upload the `.js` file from the Plugins page in Structura.

| Plugin                                     | Capabilities                                      | Description                                         |
| ------------------------------------------ | ------------------------------------------------- | --------------------------------------------------- |
| [console-log](examples/console-log/)       | `events:diagram`, `diagram:read`, `diagram:write` | Logs diagram changes to console, keyboard shortcuts |
| [mermaid-import](examples/mermaid-import/) | `io:importers`                                    | Import Mermaid flowchart files                      |

### React Plugins

React plugins are in individual folders and require a build step. They are written as
**ordinary React** — the host shares its single React instance as a build-time external, so
you `import { useState } from "react"` and use JSX directly (no `getReact()`, no bundled
React). See [structura-plugin-example-ui/README.md](structura-plugin-example-ui/README.md).

| Plugin                                                            | Capabilities                                                                                    | Description                           |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------- |
| [structura-plugin-example-ui](structura-plugin-example-ui/)       | `ui:panels`, `ui:overlays`, `diagram:read`, `events:diagram`, `storage`                         | Toolbar button, toasts, modals demo   |
| [structura-plugin-calm](structura-plugin-calm/)                   | `languages:register`, `ui:panels`, `diagram:read`, `diagram:write`, `events:diagram`, `storage` | FINOS CALM as a language, plus a pane |
| [structura-plugin-archimate](structura-plugin-archimate/)         | `languages:register`, `canvas:elements`                                                         | ArchiMate elements and exchange file  |
| [structura-plugin-observability](structura-plugin-observability/) | `canvas:elements`, `ui:panels`, `ui:overlays`, `diagram:write`                                  | Element pack + shape + UI kit panel   |

```bash
cd plugins/structura-plugin-example-ui
npm install
npm run build
# Upload dist/plugin.js from Plugins page
```

### Built-in plugins (pre-installed builds)

For a distribution that ships plugins already installed — no manual upload — build the app with
the plugins embedded:

```bash
npm run build:plugins -- structura-plugin-leanix
# or several, comma-separated:
npm run build:plugins -- structura-plugin-leanix,structura-plugin-example-ui
```

This builds each selected plugin (installing its deps if needed), embeds each `dist/plugin.js`
into the app bundle, and produces the normal `dist/` output. Pass `--no-build` to reuse an
existing `dist/plugin.js` instead of rebuilding.

Built-in plugins show up on the Plugins page with a **Built-in** badge. They activate at boot
straight from the bundle (never uploaded, never written to browser storage), so a rebuild that
ships a newer plugin version updates them automatically. Users can disable them but not
uninstall them. A plain `npm run build` ships zero built-in plugins.

## Plugin Capabilities Reference

The contract is versioned: what each API version added, how `apiVersion` ranges work and what 1.28.0
changes are in [docs/guides/plugin-api.md](../docs/guides/plugin-api.md).

See [docs/architecture/extension-points.md](../docs/architecture/extension-points.md) for the full extension point inventory.

| Capability           | Description                                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| `events:diagram`     | Subscribe to diagram changes via `onDiagramChange`                                             |
| `diagram:read`       | Read diagram data via `getDiagram()`                                                           |
| `diagram:write`      | Modify diagrams via `updateComponent()`, `moveComponents()`                                    |
| `io:importers`       | Register file importers via `registerImporter()`                                               |
| `io:exporters`       | Register file exporters via `registerExporter()`                                               |
| `ui:panels`          | Add panels to toolbar or inspector via `registerPanel()`                                       |
| `ui:overlays`        | Show toasts and modals via `overlay.showToast()`, `overlay.openModal()`                        |
| `canvas:node-types`  | Register custom node types via `registerNodeType()`                                            |
| `canvas:elements`    | Add catalog elements and SVG shapes via `registerElementPack()` / `registerShape()` (API 1.17) |
| `files:folder`       | Read and write a folder the user picked via `files` (API 1.4)                                  |
| `llm:context`        | Answer the chat for diagrams the plugin owns (`registerChatContext`, API 1.6)                  |
| `languages:register` | Register a text language: detect, validate, parse, serialize and a guide for agents (API 1.23) |

## Developing Plugins

### JavaScript Plugin Template

```javascript
(function () {
  "use strict";

  window.StructuraPlugin.define({
    manifest: {
      id: "my-plugin",
      name: "My Plugin",
      version: "1.0.0",
      author: "Your Name",
      description: "What this plugin does",
      apiVersion: "^1.0",
      capabilities: ["events:diagram"], // See reference above
    },

    activate: function (api) {
      console.log("My plugin activated!");
      // Your plugin logic here
    },

    deactivate: function () {
      // Cleanup if needed
    },
  });
})();
```

### Importer results

An importer returns plain data; the host mints ids, normalizes, and commits the whole import as one
undo step.

```javascript
StructuraPlugin.registerImporter({
  id: "my-plugin/format",
  label: "My format",
  extensions: ["txt"],
  import(contents, ctx) {
    return {
      components: [
        // C4 types, "panel", catalog categories ("aws-database", "oss-messaging", …) and
        // "<pluginId>/<name>" are kept; any other type becomes "unknown".
        { key: "orders", name: "Orders", type: "panel", x: ctx.anchor.x, y: ctx.anchor.y },
        {
          key: "db",
          name: "orders-db",
          type: "aws-database",
          cloudServiceId: "dynamodb", // picks the icon (API 1.3)
          technology: "DynamoDB", // C4 and catalog components (API 1.3)
          parentKey: "orders", // nest in a new or existing component (API 1.3)
          x: 40, // relative to the parent when nested
          y: 40,
        },
      ],
      // source/target: a component key, or an existing component id from ctx.
      connections: [{ source: "db", target: "orders", label: "" }],
      warnings: [],
    };
  },
});
```

A `parentKey` that is missing, names a component that cannot hold this type, or closes a cycle
puts the component at the top level. Connections whose ends cannot be resolved are skipped and
counted.

### Laying out a graph: the host's engine (API 1.19)

`api.layout.arrange(graph)` lays a graph out with the canvas's own engine (ELK, left to right,
the Arrange spacing), so a plugin that builds a picture does not bundle a layout engine of its
own. It needs no capability: it reads and writes nothing.

```javascript
const { boxes } = await api.layout.arrange({
  nodes: [
    { id: "shop", parentId: null, width: 240, height: 160 },
    { id: "api", parentId: "shop", width: 180, height: 80 },
    { id: "db", parentId: "shop", width: 180, height: 80 },
  ],
  edges: [{ id: "api-db", sourceId: "api", targetId: "db" }],
});
// boxes.api → { x, y, width, height }, relative to "shop"; "shop" is sized to hold both.
```

Sizes are the plugin's: the engine places the boxes it is given and fits a node with children
around them. Each box comes back relative to its parent (a root's to the layout origin). Give
nodes a `position` (where they are drawn now, relative to their parent) and the engine keeps
that order instead of choosing its own. Edge routes are not returned — the canvas routes
connections itself. Malformed nodes and edges (no id, no finite size, an end not in `nodes`) are
dropped. Declare `"apiVersion": "^1.19"` to rely on it.

Since API 1.20 an edge may carry the `label` the canvas draws on it (and its `technology`):
the engine reserves room for that pill between the two ends, sized by the host the way the
canvas sizes it, so a labelled graph lays out as the canvas's Arrange lays it out. Leave it out
only for an edge drawn without a label.

### Placing a diagram the way the canvas does (API 1.21)

`api.layout.place({ graph, previous?, diagramId? })` takes an importer graph (API 1.3) and returns
every component's box by key, relative to its parent — placed by the canvas itself, so a plugin
that keeps a diagram in step with its own source neither sizes nor positions anything:

- Sizes are the canvas's for each type; sizes and positions in `graph` are ignored.
- With nothing in `previous`, the graph is laid out by the canvas's Arrange (reading direction,
  sources first, spacing, edge labels; no references).
- With `previous` (where elements are drawn now, by key, with their `parentKey`), what is still
  under the same parent keeps its box exactly; each new element goes beside what it is connected
  to, along the reading, where it overlaps nothing — the canvas's automatic mode — and containers
  grow to hold what lands in them. A width or height of 0 in `previous` means "not known".
- `diagramId` places for that diagram: its reading direction and Arrange settings.

Declare `"apiVersion": "^1.21"` to rely on it. `api.layout.arrange` (above) stays the bare engine
for a plugin that only wants boxes for a graph it sizes itself.

### Structura's components: the UI kit (API 1.18)

Draw plugin UI with the host's own components, so it matches Structura in light and dark, with
the same focus rings and disabled states — instead of copying Tailwind classes, which only
exist while the host's CSS happens to use them.

| Component                    | Props (besides `className` / `style`)                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `Button`                     | `variant`: `default` `secondary` `outline` `ghost` `destructive` `link`; `size`: `default` `sm` `lg` `icon`; button attributes |
| `Input`, `Textarea`, `Label` | the HTML element's attributes                                                                                                  |
| `Field`                      | `label`, `hint`, `error`, `htmlFor`; one control as children (gets the id and `aria-describedby`)                              |
| `Checkbox`, `Switch`         | `checked`, `defaultChecked`, `onCheckedChange(boolean)`, `disabled`                                                            |
| `Select`                     | `options: [{ value, label, disabled? }]`, `value`, `defaultValue`, `onValueChange(value)`, `placeholder`                       |
| `Badge`                      | `variant`: `default` `secondary` `destructive` `outline`                                                                       |
| `Card`                       | `title`, `description`, `footer`, children                                                                                     |
| `Tabs`                       | `tabs: [{ value, label, content }]`, `value`, `defaultValue`, `onValueChange`                                                  |
| `Tooltip`                    | `content`, `side`; one element as children                                                                                     |
| `Separator`                  | `orientation`                                                                                                                  |
| `Stack`                      | `direction` (`column`), `gap` (×4px, 2), `align`, `justify`, `wrap`                                                            |

**JavaScript plugins** (no build) use `api.ui`:

```javascript
activate: function (api) {
  var ui = api.ui;
  api.registerPanel({
    id: "my-plugin/panel",
    slot: "element-inspector",
    title: "My panel",
    component: function () {
      return React.createElement(ui.Button, { variant: "outline" }, "Run");
    },
  });
}
```

**Bundled plugins** import `@structura/ui`, an external bound to a host global like `react`:

```javascript
// vite.config.js
rollupOptions: {
  external: ["react", "react/jsx-runtime", "@structura/ui"],
  output: {
    globals: {
      react: "__REACT__",
      "react/jsx-runtime": "__REACT_JSX_RUNTIME__",
      "@structura/ui": "__STRUCTURA_UI__",
    },
  },
}
```

```tsx
import { Button, Field, Input, Stack } from "@structura/ui";
```

`npm run sync-types` copies the kit's types (`src/types/structura-ui.d.ts`); map them in
`tsconfig.json` with `"paths": { "@structura/ui": ["./src/types/structura-ui.d.ts"] }`. Declare
`"apiVersion": "^1.18"`. For anything the kit lacks, use the theme tokens —
`hsl(var(--foreground))`, `--muted-foreground`, `--primary`, `--border`, `--card`, … — which
follow light and dark. Icons: bundle your own (`lucide-react` tree-shakes).

### Element packs and shapes (API 1.17)

`registerElementPack` adds a family of catalog elements — cards with an icon and a category
accent, like the AWS services — and `registerShape` adds SVG shapes. Both appear in the
palette, the element catalog, search and the assistant, under one group per plugin. The format
is the host's built-in pack format (`src/features/elements/packs/<id>/pack.json`); see the
`examples/element-pack` plugin.

```javascript
api.registerElementPack({
  id: "my-plugin", // must equal the manifest id; types become "my-plugin/<id>"
  label: { en: "Acme Cloud", "pt-BR": "Acme Cloud" },
  categories: [
    {
      id: "compute",
      label: { en: "Compute", "pt-BR": "Computação" },
      description: { en: "Acme compute.", "pt-BR": "Computação da Acme." },
      accent: { light: "#3366ff", dark: "#6b8cff" }, // hex or "H S% L%"
    },
  ],
  services: [{ id: "vm", name: "VM", category: "compute", icon: "vm", concepts: ["serverless"] }],
  icons: { vm: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">…</svg>' },
});

api.registerShape({
  id: "hexagon",
  label: { en: "Hexagon", "pt-BR": "Hexágono" },
  viewBox: "0 0 100 88",
  paths: ["M26 2 H74 L98 44 L74 86 H26 L2 44 Z"], // path data only
});
```

Every label needs `en` and `pt-BR`. The pack is validated: an unknown category, a missing
icon, a duplicate id or an outline with anything but path data throws, registering nothing.
Plugin ids with dots or capitals cannot carry a pack (pack ids are lowercase letters, digits
and dashes). Disabling the plugin removes its elements; nodes already drawn show as unknown,
data kept, until it is enabled again.

### Editing diagrams and folders (API 1.4)

```javascript
// A pane docked beside the canvas, toggled from the canvas toolbar.
api.registerPanel({
  id: "my-plugin/pane",
  slot: "document-pane",
  title: "My pane",
  component: Pane,
});

function Pane() {
  const { CodeEditor } = api.ui; // the host's Monaco; no need to bundle an editor
  return (
    <CodeEditor
      value={text}
      language="yaml"
      onChange={setText}
      onSave={save}
      markers={[{ line: 3, message: "unknown field", severity: "error" }]}
    />
  );
}

// A folder the user picks, remembered per binding id (re-asks permission after a reload).
const folder = (await api.files.open(diagramId)) ?? (await api.files.pick(diagramId));
const names = await folder.list(); // top-level file names
const stats = await folder.stats(); // API 1.9: [{ name, lastModified, size }] — poll for outside changes
await folder.write("a.yaml", await folder.read("a.yaml"));

// Several diagram changes as one undo step; returns the ids created per key.
const { idsByKey, connectionIds } = api.applyChanges({
  remove: [oldId],
  update: [{ id, name: "orders", technology: "Go", cloudServiceId: "lambda" }],
  move: [{ id, x: 10, y: 20 }],
  add: [{ key: "db", name: "orders-db", type: "aws-database", x: 0, y: 0 }],
  connect: [{ source: id, target: "db", label: "writes" }],
});
```

`files` never exposes the directory handle; names that would leave the folder are rejected.
`applyChanges` normalizes `add` like importer results and ignores ids that are not in the diagram.

### Rename in the code editor (API 1.5)

```javascript
<CodeEditor
  value={text}
  rename={{
    // The renameable symbol at a text offset, or null ("Nothing here can be renamed").
    resolve: (offset) => symbolAt(text, offset), // { start, end, text }
    // Apply it yourself (it may span files); return a message to refuse.
    rename: async (offset, newName) => (taken(newName) ? "Already used" : apply(offset, newName)),
  }}
/>
```

F2 opens Monaco's rename box on the symbol; the provider only answers for this editor.

### Chat context (API 1.6)

```javascript
api.registerChatContext({
  id: "my-plugin/chat",
  // Take over the chat of the diagrams you own (e.g. bound to your files).
  appliesTo: (diagramId) => owned.has(diagramId),
  // Replaces the built-in diagram prompt. `input`: { diagramId, locale, attempt, maxAttempts }.
  systemPrompt: (input) => `You edit my files…\n${currentFiles()}`,
  // The model's full reply: apply it, say what to show, or ask the model to fix something.
  handleReply: async (text, input) => {
    const problems = await applyAndValidate(text);
    return problems.length > 0
      ? { reply: "", retry: `Fix these:\n${problems.join("\n")}` }
      : { reply: "Done." };
  },
});
```

Since API 1.7 a result may carry a `preview`: `{ componentIds, connectionIds, title, keep?, discard? }`.
The host shows those as pending (highlighted, Keep / Discard), fits the canvas to them and adds a
suggestion card. Discard calls `discard`, which may return a message to refuse (shown; the change is
kept); without `discard` only Keep is offered. A new message keeps the previous pending reply.

Since API 1.8 a context may also present the chat while it applies — `presentation({ diagramId,
locale })` returns `{ title, subtitle?, suggestions? }` for the header and empty state — and
`subscribe(listener)` tells the host when `appliesTo` or the presentation may have changed.

The host calls the model at most 3 times per user message (`retry` is ignored on the last
attempt). Retry turns are not shown; the thread keeps the user's message and the final `reply`.

### React Plugin Setup

See [structura-plugin-example-ui/README.md](structura-plugin-example-ui/README.md)
