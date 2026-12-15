# structura-embed

A typed client for embedding [Structura](https://structur.dev) in a page: drive the **editable embed**
with the host API (render and validate text, list and read, export, **screenshot**, add icons), change its
diagram and hear every edit, or hand the read-only **viewer** a diagram. It speaks the `postMessage`
protocols of the embeds ([ADR-0018](../../docs/adr/0018-host-api-one-contract-many-transports.md)) so you
do not have to. No dependencies, browser only, ESM with types.

```sh
npm install structura-embed
```

## The editable embed

```ts
import { createEditor, HostError } from "structura-embed";

const editor = createEditor({
  url: "https://your-embed-host.example.com/embed-editor.html", // where you serve the embed
  container: document.getElementById("structura")!, // an iframe is made here
  theme: "dark",
});
await editor.ready;

const problems = await editor.validate("mermaid", text);
const drawn = await editor.render("mermaid", text, {
  newDiagramName: "Checkout",
  review: "propose",
});
const png: Blob = await editor.screenshot(drawn.diagramId); // the whole diagram, whatever the pan and zoom

editor.onSnapshot((diagram) => save(diagram)); // every committed edit
await editor.apply({
  add: [{ key: "n", type: "container", name: "Cache", parent: null, x: 0, y: 0 }],
});

try {
  await editor.list();
} catch (error) {
  if (error instanceof HostError && error.code === "forbidden") /* the scope is not granted */ ;
}
editor.destroy();
```

`editor.call(method, params)` is any host API method, typed by name; the helpers fill the names in.
`kind` on `validate` and `render` reads the text as a diagram kind (`guided`, `value-stream`,
`context-map`).

### The embed is closed by default

The host API answers only a page whose origin the **embed build** lists, and only within the scopes
listed. You build and serve the embed yourself, so its origins are yours:

```sh
VITE_EMBED_ALLOWED_ORIGINS="https://app.example.com=read+draw+screenshot" npm run build:embed
```

Scopes: `read` (languages, guides, validate, list, get, export), `draw` (render), `icons`,
`screenshot`. A call outside the scopes rejects with `HostError` (`forbidden`). A page whose origin is
not listed gets **no answer at all**, so the call rejects with a `TimeoutError` that says so. Nothing
in any scope deletes or edits what exists; `apply` is the host changing its own diagram.

## The viewer

```ts
import { createViewer } from "structura-embed";

const viewer = createViewer({
  url: "https://structur.dev/viewer",
  container: document.getElementById("diagram")!,
  diagram: exportedJson, // as Export → JSON writes it; or `await viewer.load(json)` later
});
```

## Notes

- Options `iframe` (drive one you already have) or `container` (make one). The client trusts one
  origin, the one of `url`: it posts to it and hears only its frame from it.
- If your own iframe is already loaded, the embed's first "ready" may have passed: create the client
  before the iframe loads, or let the client make the iframe.
- `DiagramSnapshot`, `DiagramChanges` and `ApplyResult` are opaque in this version: they are the plugin
  API's shapes (`getDiagram`, `applyChanges`), documented with the app.
- Timeouts: `timeoutMs` (30 s) per call, `readyTimeoutMs` (60 s) for the embed to announce itself.
- The host API's types come from the app's own file (`src/host-api-protocol.ts` is a verbatim copy; a
  test in the app fails when they differ). `HOST_API_VERSION` and `hostApiCompatible` are exported.

MIT.
