# Design

Context and findings: [ADR-0020](../../../docs/adr/0020-one-viewmode-a-view-library.md). This file is
the how.

## A ratchet first

The first task adds the guard in report mode: it computes the import graph from the viewer's entry
and compares it with a checked-in baseline of today's violations (the 439 files, the forbidden
modules reached, and the chain to each). Every later task removes entries from that baseline, and
the test fails when the baseline grows or when a listed violation is gone but still listed. The
baseline file is deleted by the last task and the guard becomes absolute. This gives each cut a
measurable result and keeps the suite green between them.

The graph is read with the TypeScript compiler API over the repo's own files (static imports, and
dynamic `import()` counted as reachable but marked lazy). It follows the `@` alias. Tests and
`*.stories` are excluded.

## Cutting the chains

Every cut is the same move: the reader's code depends on a smaller module, and the editor's code
depends on it too.

| Chain                                                                                                        | Cut                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ViewerCanvas` → `canvas/flow` barrel → `FlowPanel` → `MermaidImportDialog` → Monaco, `languages`, `plugins` | The reader imports from `canvas/flow/reading/*`, `flowState`, `visibleTarget` and the mode context by path, not the barrel. A new `canvas/flow/reading/index.ts` is the reader's entry. The editor keeps the barrel. A lint rule (`no-restricted-imports`) forbids the barrel inside `features/viewer`. |
| `EditableEdge` → `CollabEdgeHighlight` → `collaboration`                                                     | The highlight becomes a slot: `EditableEdge` renders an `edgeOverlay` from a context; the editor's provider supplies `CollabEdgeHighlight`; the viewer supplies none. `EditableEdge` no longer imports collaboration.                                                                                   |
| `frameDiagram` → `diagram.store`                                                                             | `frameDiagram` takes the diagram's overlay inputs as an argument. The hook that wraps it reads the store in the editor and takes them from props in the viewer.                                                                                                                                         |
| `ViewerLegendOverlay` → `kvStorage`                                                                          | The collapsed state comes from props (`legendHostMode`, already there) with an in-memory default; a host that wants it remembered passes `onLegendToggle`. The app's `/viewer` supplies a `kvStorage`-backed handler.                                                                                   |
| `FlowRecorderPanel` → `JsonField` → `useTheme`                                                               | Not on the reader's path once the barrel is cut; `useTheme` stays with the editor. If a reader module still needs the theme it takes `theme` as a prop.                                                                                                                                                 |
| `CanvasSearch` → `element.registry` → `i18n`                                                                 | The search reads element names through a resolver prop (`describeElement`), defaulting to the registry in the editor; the viewer passes the one built from its own per-instance i18n.                                                                                                                   |
| `ViewerSidePanels` → `components/PanelRail`                                                                  | The rail is a viewer-local component sharing the same classes through a small primitive, not the app's panel system.                                                                                                                                                                                    |

## Router-free

`ViewerNavigationContext` carries `onNavigate(target)` where `target` is
`{ kind: "service", id } | { kind: "diagram", id }`, default a no-op. `Badges` calls it for the
service badge. The editor's `DiagramLinkField` and `useCanvasController` are editor code; the task
confirms which are on the viewer's runtime path (only `Badges` threw in the spike) and moves any that
are. The app's `/viewer` route provides a value that calls `useNavigate`.

## State per instance

A `ViewerStateProvider` creates, once per mount, instances of the stores the viewer needs, from the
same `create(...)` definitions the editor uses, exposed as factories (`createFocusTrailStore`, ...).
Modules shared with the editor read the store from a context hook that returns the editor's singleton
when there is no provider. This keeps the editor's imports and hot path untouched and gives the viewer
isolation without a second implementation. The viewer never calls `useDiagramStore`; what it needs
from a diagram it gets from the `diagram` prop and `catalog`.

The set of stores is decided by the baseline, not by this document: the spike's guesses
(`focusTrail`, `canvas-preferences`, `catalogUi`, the icon store) are checked first.

## i18n

An i18next instance created with `createInstance()`, `en` and `pt-BR` loaded, `fallbackLng: "pt-BR"`
as the app, and the language taken from a `locale` prop with the host's `navigator.language` as
default. It is provided with `I18nextProvider` at the viewer's root. The viewer uses `useTranslation`
as today; the provider changes which instance answers.

## The embed and the VSCode extension

`EmbedPreview` keeps its protocol and its tests. It mounts the viewer without `MemoryRouter`. A new
test replays the VSCode extension's message sequence against it and asserts the same output messages,
so a regression in the contract fails here and not in the extension.

## Alternatives rejected

- **Fork a reader-only canvas.** It fixes the dependency problem on day one and creates the second
  viewmode that ADR-0020 forbids.
- **Mock the stores in the package build.** It hides the reach instead of removing it, and the
  bundle still carries the editor.
- **Isolate in an iframe only.** It already exists for hosts that want it (ADR-0018); it does not
  help the app's own `/viewer` or a page that wants no frame.
