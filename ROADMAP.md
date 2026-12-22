# Structura Roadmap

This document reflects the current direction of Structura. Items are subject to change based on community feedback and maintainer priorities.

> Want to influence the roadmap? Open a [feature request](https://github.com/clarkjoao/Structura/issues/new?template=feature_request.yml) or upvote existing ones.

---

## ✅ Completed

- C4 Model levels (Context, Container, Component) with drill-down navigation
- AWS Services catalog (~140 service types)
- Flow recording, step-by-step playback, and Mermaid sequence diagram export
- Full undo/redo history stack per diagram
- Export: JSON, draw.io XML, Mermaid
- Folder organization for diagram dashboard
- Dark/Light theme
- Pattern library (reusable component panels)
- Grid Tidy Up layout (`computeGridLayout`)
- Auto Layout Left→Right (`computeLayeredLayout`)
- LLM integration (AI-assisted diagramming)
- Atomic filesystem writes via File System Access API
- Fine-grained Zustand selectors for performance with 300+ nodes
- Mermaid import (flowchart and sequence diagrams)
- Plugin system foundation (`StructuraPlugin` API, manifest validation, local-file plugins)
- Canvas plugin MVP: scoped `StructuraPluginApi` facade (`apiVersion: "1.1.0"`), contribution registries (node-types, importers, exporters, panels), `/plugins` settings page, Mermaid example plugin
- Plugin diagram API: read/write surface for diagrams (`getDiagram`, `getActiveDiagramId`, `updateComponent`, `moveComponents`, `onDiagramChange`, namespaced `storage`)
- Editable step edges: orthogonal routing, corner handles, segment drag preview, grid snapping
- Rebuilt editable edges with persistent `EdgeLayout` schema (control points, edge toolbar)
- Azure, Google Cloud, Kubernetes and OSS element catalogs on a single element registry (ADR-0010)
- Versions (AS-IS / TO-BE variants with compare mode)
- Read-only viewer, share links and iframe embedding
- Bulk export of diagrams, folders or the whole workspace
- Experimental live sessions through a self-hosted WebSocket relay (`server/`, plus a wire-compatible Go relay in `go-server/`)
- Diagram reading direction (left to right or top to bottom, ADR-0013)

---

## 🚧 In Progress

### Performance

- [x] `useCanvasNodes.ts` fine-grained selectors: reviewed, nothing left to split (three store subscriptions, identity caches already in place)
- [x] Remove `structuredClone` from the hot undo/redo path in `history.slice.ts` (undo/redo now swap Immer-shared snapshots)
- [x] Trailing throttle on resize layout commits (`useNodeDragParenting`, 100 ms while the handle is held, final size on release)

### Persistence Hardening

- [x] Phase 2: Broken architectural contracts (store bypasses, missing `defaultStorage` calls)
- [x] Phase 3: Incomplete undo/redo across scenes, flows, services, folders, and edge layouts (services and deleted diagrams now undoable; see `docs/investigation/persistence-hardening-audit.md`)
- [x] Phase 4: Sensitive data exposure audit (secrets are session-only; embed host messages are origin-checked; remaining notes in `docs/investigation/persistence-hardening-audit.md`)

---

## 📋 Planned

### Workspace & Organization

- [ ] Workspace-level organization for products with many diagrams
- [ ] Diagram search and filtering

### Diagramming

- [ ] Alignment tools (snap to grid, distribute, align edges) — coordinate space fix implemented, pending validation
- [ ] Structurizr DSL import/export
- [ ] Code-level (C4 Level 4) diagram support
- [ ] Cross-diagram reference node (link a node to a component in another diagram, with broken-reference detection)
- [ ] Semantic panel elements: AWS Account, Control Plane, Service Mesh; request/response contract nodes
- [ ] Fix draw.io export edge-style mapping (smoothstep/bezier styles, `animated` flag, custom edge colors are currently lost)

### Documentation & Decisions

- [ ] In-app ADR records linked to diagrams and components (MADR-style, exportable)

### Export

- [ ] Animated flow export (GIF/WebP of step-by-step flow playback)

### Developer Experience

- [ ] Increase unit test coverage to 80%+
- [ ] E2E test coverage for critical flows (undo/redo, persistence, drag-to-parent)
- [ ] Storybook for component library

### Collaboration _(experimental)_

- [ ] Harden live sessions (the WebSocket relays in `server/` and `go-server/`) beyond experimental status

---

## Versioning

Structura follows [Semantic Versioning](https://semver.org/). Breaking changes to the diagram JSON format will be documented with a migration guide.

---

_Last updated: October 2026._
