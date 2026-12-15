# structura-plugin-archimate

[ArchiMate](https://www.opengroup.org/archimate-forum) (The Open Group) in Structura: its element types
in the catalog, and its standard file format as a text language.

ArchiMate's standard file format is the **Model Exchange File Format**: XML in the namespace
`http://www.opengroup.org/xsd/archimate/3.0/`, with an XSD, which Archi and other tools import and export.
(Archi's own `.archimate` file is a different, tool-specific format: export the exchange file from Archi.)

## What it adds

- **Elements** (API 1.17): the ArchiMate 3.2 element types as a catalog family, a category per layer
  (Strategy, Business, Application, Technology, Physical, Motivation, Implementation and migration, Other),
  each with a line icon in its layer's colour. They are components of type
  `structura-plugin-archimate/<slug>`, e.g. `business-actor`, `application-component`, `node`.
- **A language** (API 1.23, ADR-0015) `structura-plugin-archimate:archimate`, offered as an importer and an
  exporter and to agents, with a guide:
  - **Import**: elements and relationships of an exchange file. When the model has views, the first is drawn
    (its elements, and the relationships its connections show); without views, everything. Relationships
    become connections labelled with their name and carrying their type (Serving, Flow, …) as the technology.
    Structura arranges what it draws, so positions are not read.
  - **Export**: a diagram as a model with its elements, relationships and one view. A component of the family
    keeps its type; a person becomes a BusinessActor, a table a DataObject, a panel a Grouping, anything else
    an ApplicationComponent. A connection's technology names the relationship type, else Association.
  - **Validate**: coded `ARCHIMATE_*` problems with lines — XML that is not well formed, a root that is not
    `model`, a missing or duplicate identifier, an unknown element or relationship type, a relationship that
    names nothing the model has.

- **A pane** (API 1.4), the _ArchiMate_ toggle beside the canvas, as CALM's and opscr's: the XML the plugin
  reads, in the host's editor with problems on their lines; _Reload from diagram_ and _Apply to diagram_ (one
  undo step). A diagram drawn from an import shows that file with all its views (the plugin remembers the last
  import and recognises it by the names it drew); otherwise it shows what the diagram exports. **Settings**
  say how much of the XML is drawn: the _View_ (the first view, all elements, or a view by name) and the
  _Layers_ (a toggle per layer the model has, with its element count). The XML is never changed by them; the
  canvas shows what it reads, and edits on the canvas are not written back.

## What it does not do (yet)

- It does not validate against the XSD, nor enforce ArchiMate's relationship rules (which relationship is
  allowed between which element types).
- Junctions, relationships of relationships, nesting in a view and the other views of a model are not drawn.
- No notation shapes (the elements are catalog cards with an icon) and no viewpoints.
- CALM's Hub "EA layers" lens (a CALM architecture seen as ArchiMate) is not here: that is a conversion from
  CALM, not the ArchiMate format.

## Build and test

```bash
npm install --legacy-peer-deps
npm run build      # syncs the plugin API types, then bundles dist/plugin.js
npm run typecheck
npm test
```

Upload `dist/plugin.js` on the Plugins page, or bundle it with `STRUCTURA_BUNDLED_PLUGINS=structura-plugin-archimate`.
