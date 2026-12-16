# @structura/view

Structura's read-only canvas as a library ([ADR-0020](../../docs/adr/0020-one-viewmode-a-view-library.md)).
Pass a Structura diagram (the app's JSON) and get the picture the app, the VS Code preview and
`/viewer` draw: it is the **same component** (`ViewerCanvas`), not a copy.

It renders **JSON, laid out**. Text languages (Mermaid, CALM, opscr, ArchiMate) are compiled to
Structura JSON before they get here; no plugin runtime, no code editor and no layout engine ship in
this package.

## React

```tsx
import { StructuraView } from "@structura/view";

<StructuraView
  diagram={diagram}          // a Structura Diagram, positions included
  theme="dark"               // "light" (default) | "dark"
  locale="pt-BR"             // "en" | "pt-BR"; the page's language when absent
  searchable
  panels                     // the inspector and flows list beside the canvas
  onElementClick={(el) => …}
  onNavigate={(target) => …} // a link to a service or diagram; nothing navigates unless you do
  onError={(error) => …}     // { kind: "invalid-diagram" | "render", message }
  fontFamily="Inter, sans-serif"
/>;
```

`react` and `react-dom` are peer dependencies. Give the component a parent with a height.

## Plain JavaScript

```js
import { mount } from "@structura/view/mount"; // React is bundled in this entry

const view = mount(document.getElementById("view"), { diagram, theme: "light" });
view.update({ diagram: next, theme: "dark" });
view.destroy();
```

## Check a diagram before you send it

```js
import { validateDiagram } from "@structura/view"; // also from "@structura/view/mount"

const result = validateDiagram(json);
if (!result.ok)
  console.warn(result.problems); // every problem found, at most 20
else view.update({ diagram: result.diagram }); // the typed diagram
```

`isDiagram(json)` is the same check as a type guard. It is the check the viewer runs itself, so a
payload that passes here is not rejected there. It checks the shape a render needs (`snapshot`
with `components` and `connections`, and the `nodeLayouts` and `edgeLayouts` objects, each
component with a `type`, each connection with both ends, each node layout with a numeric `x` and
`y`), not the schema's version or what the elements mean.

## Errors

A diagram that is not a diagram (a missing `snapshot`, a layout that is not an object) is checked
before it is drawn: the viewer shows a message in its own language and calls `onError` once with
`kind: "invalid-diagram"`. Anything that throws while drawing becomes `kind: "render"` the same way.
Both recover when you pass a different `diagram`. The check is structural; the schema's version and
migrations belong to whoever produced the JSON.

## Fonts

The package ships no web font. The viewer uses the system's sans-serif unless you pass `fontFamily`;
a web font your page loads (`@font-face`, a `<link>` to a font service) is usable inside the shadow
root.

## What it does not do to your page

- **CSS** is compiled into the package and lives in a Shadow DOM. Your styles do not reach the
  viewer, and Tailwind's preflight does not reach you. Overlays (menus, popovers) render inside it.
- **State** is per instance: two viewers on a page do not share a selection, a focus trail or a
  language. It never reads or writes your `localStorage`, your router or your i18n.
- **Language** is its own i18next instance with `en` and `pt-BR` bundled.

## Contract

`StructuraViewProps` is the public surface: additions are minor, removals major. The diagram
schema has its own version and migrations. `demo/` is a plain-JS page that mounts it, with a JSON field that pushes `update`; `npm run test:view`
(repository root) drives the built package in a browser against it.

## Build

`npm run build:view` at the repository root (two Vite builds: `index.js` with React external,
`mount.js` with React bundled). Icons load on demand, one chunk per icon, so `dist/` holds many
small files.
