import { describe, expect, it } from "vitest";
import type { Node } from "@xyflow/react";
import { createTestDiagramStore } from "@/features/diagram/store/test-utils";
import { duplicateSelection } from "./duplicateSelection";

function asNodes(ids: string[]): Node[] {
  return ids.map((id) => ({ id, position: { x: 0, y: 0 }, data: {} }));
}

describe("duplicateSelection", () => {
  it("preserves tags, description, and technology on the copy", () => {
    const store = createTestDiagramStore();
    const diagram = store.getState().addDiagram("Dup", "context");
    store.getState().openDiagram(diagram.id);

    const original = store.getState().addComponent("system", "API Gateway", null, {
      x: 100,
      y: 100,
    });
    store.getState().updateComponent(original.id, {
      tags: ["edge", "public"],
      description: "Entry point",
      technology: "Kong",
    });

    const active = store.getState().diagrams[store.getState().activeDiagramId!];
    const newIds = duplicateSelection({
      diagram: active,
      nodes: asNodes([original.id]),
      copyToClipboard: (ids) => store.getState().copyToClipboard(ids),
      pasteFromClipboard: (position, options) =>
        store.getState().pasteFromClipboard(position, options),
    });

    expect(newIds).toHaveLength(1);
    const copy =
      store.getState().diagrams[store.getState().activeDiagramId!].snapshot.components[newIds[0]];
    expect(copy.id).not.toBe(original.id);
    expect(copy.tags).toEqual(["edge", "public"]);
    expect(copy.description).toBe("Entry point");
    expect("technology" in copy && copy.technology).toBe("Kong");
  });

  it("keeps parent when duplicating siblings inside the same panel", () => {
    const store = createTestDiagramStore();
    const diagram = store.getState().addDiagram("Dup", "context");
    store.getState().openDiagram(diagram.id);

    const panel = store.getState().addComponent("panel", "Zone", null, { x: 0, y: 0 });
    const childA = store.getState().addComponent("container", "A", panel.id, { x: 40, y: 40 });
    const childB = store.getState().addComponent("container", "B", panel.id, { x: 80, y: 80 });
    store.getState().updateComponent(childA.id, { tags: ["keep"] });

    const active = store.getState().diagrams[store.getState().activeDiagramId!];
    const newIds = duplicateSelection({
      diagram: active,
      nodes: asNodes([childA.id, childB.id]),
      copyToClipboard: (ids) => store.getState().copyToClipboard(ids),
      pasteFromClipboard: (position, options) =>
        store.getState().pasteFromClipboard(position, options),
    });

    expect(newIds.length).toBeGreaterThanOrEqual(2);
    const after = store.getState().diagrams[store.getState().activeDiagramId!];
    for (const id of newIds) {
      expect(after.snapshot.components[id].parentId).toBe(panel.id);
    }
    const taggedCopy = newIds
      .map((id) => after.snapshot.components[id])
      .find((component) => component.tags?.includes("keep"));
    expect(taggedCopy).toBeDefined();
  });
  describe("a panel", () => {
    function setup(direction?: "TB") {
      const store = createTestDiagramStore();
      const diagram = store.getState().addDiagram("Dup", "context");
      store.getState().openDiagram(diagram.id);
      const panel = store.getState().addComponent("panel", "Zone", null, { x: 100, y: 100 });
      const child = store.getState().addComponent("container", "A", panel.id, { x: 40, y: 40 });
      store.getState().updateNodeLayout(panel.id, { x: 100, y: 100 }, { width: 400, height: 300 });
      const id = store.getState().activeDiagramId!;
      if (direction) store.setState((s) => void (s.diagrams[id].direction = direction));
      const duplicate = () =>
        duplicateSelection({
          diagram: store.getState().diagrams[id],
          nodes: asNodes([panel.id]),
          copyToClipboard: (ids) => store.getState().copyToClipboard(ids),
          pasteFromClipboard: (position, options) =>
            store.getState().pasteFromClipboard(position, options),
        });
      return { store, id, panel, child, duplicate };
    }

    it("lands to the right of the original, children along", () => {
      const { store, id, panel, duplicate } = setup();
      const newIds = duplicate();
      const layouts = store.getState().diagrams[id].nodeLayouts;
      const copy = newIds.find(
        (n) => store.getState().diagrams[id].snapshot.components[n].type === "panel",
      )!;
      expect(layouts[copy]).toMatchObject({ x: 540, y: 100 });
      expect(layouts[panel.id]).toMatchObject({ x: 100, y: 100 });
      const kid = newIds.find((n) => n !== copy)!;
      expect(store.getState().diagrams[id].snapshot.components[kid].parentId).toBe(copy);
    });

    it("keeps the size of the original", () => {
      const { store, id, duplicate } = setup();
      const newIds = duplicate();
      const copy = newIds.find(
        (n) => store.getState().diagrams[id].snapshot.components[n].type === "panel",
      )!;
      expect(store.getState().diagrams[id].nodeLayouts[copy]).toMatchObject({
        width: 400,
        height: 300,
      });
    });

    it("lands below the original when the diagram reads top to bottom", () => {
      const { store, id, duplicate } = setup("TB");
      const newIds = duplicate();
      const copy = newIds.find(
        (n) => store.getState().diagrams[id].snapshot.components[n].type === "panel",
      )!;
      expect(store.getState().diagrams[id].nodeLayouts[copy]).toMatchObject({ x: 100, y: 440 });
    });
  });
});
