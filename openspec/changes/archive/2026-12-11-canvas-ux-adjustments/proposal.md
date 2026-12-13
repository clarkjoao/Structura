# Proposal

## Why

Four rough edges in the editor canvas, all found in daily use:

1. **Navigating from the Connections tab loses where you were.** Selecting a node, opening the
   Connections tab and pressing "go to" on a peer makes the peer the selection. There is no way
   back to the node you came from.
2. **Edges cannot be multi-selected.** `selectedEdgeId` is a single `string | null`. Shift/Cmd+click
   on edges does nothing, Delete removes one edge, and Cmd+A selects only nodes.
3. **Duplicating a group puts the copy on top of the original.** Duplicate pastes at the selection
   centre + 20 px, so a duplicated panel overlaps the one it came from.
4. **Side panels stack.** The inspector and a plugin document pane can be open together (flows
   already replaces the inspector), which squeezes the canvas. Only one docked panel should be open
   at a time; the assistant chat is the only panel allowed beside another.

## What Changes

- **Focus trail (back navigation)**: "go to" in the Connections tab (and the references list, and
  the ref-original button in `NodeQuickActionsBar`) pushes the current selection and viewport on a
  trail. A "Back to <name>" button in the inspector header and the `Alt+ArrowLeft` shortcut pop it,
  restoring selection and viewport. Searching, clicking on the canvas, Esc and changing diagram
  clear the trail.
- **Edge multi-selection**: new `selectedEdgeIds: Set<string>` in `useCanvasSelectionStore`, with
  `selectedEdgeId` kept as its _primary_ member (same invariant as nodes). Shift/Cmd/Ctrl+click on
  an edge toggles it. Delete removes every selected edge. A new multi-edge inspector edits the
  common style of N edges. Nodes and edges can be selected together (a box selection or Cmd+A).
- **Cmd+A cycles**: first press selects everything (nodes and edges); each further press within
  1.5 s moves All → Nodes only → Edges only → All. A toast names the current scope.
- **Duplicate placement**: when the duplicated selection contains a panel/group, the copy is
  placed outside the original's bounding box, on the diagram's reading axis (right when
  `direction` is `LR`/absent, below when `TB`), at the first spot that overlaps no other top-level
  node. Duplicating plain nodes is unchanged.
- **One docked panel at a time**: the inspector, the flows panel and plugin document panes are
  mutually exclusive; opening one closes the others. The chat is independent and may be open with
  any of them (or alone).

## Capabilities

### New Capabilities

- `canvas-focus-trail`: going back after navigating from one element to another.
- `canvas-edge-selection`: selecting several edges, selecting all by scope, deleting and editing
  them.
- `canvas-duplicate-placement`: where a duplicated selection lands.
- `canvas-side-panels`: which docked panels may be open together.

### Modified Capabilities

(none — no existing spec covers these behaviours; `canvas-navigation` is about diagram navigation,
not canvas selection)

## Non-Goals

- A general undo/redo for selection or viewport (the trail is one-purpose and in-memory).
- Persisting the trail, or any edge selection, across reloads or in the share link.
- Collaboration: a collaborator sees only the primary edge, as today (`useCollabSelectionBroadcast`
  keeps sending one id). Broadcasting the full set is out of scope.
- Reconnecting or re-routing several edges at once; waypoint editing stays single-edge.
- Changing the chat panel, its content or its width.
- Changing how nodes are multi-selected, dragged or duplicated beyond the placement rule.
- Removing the `connectionId` field of the plugin API (it stays; `connectionIds` is added).
