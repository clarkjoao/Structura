import { describe, expect, it } from "vitest";
import "@/features/elements/bootstrap";
import type { UserTemplate } from "../../model/diagram.types";
import { createTestDiagramStore } from "../test-utils";

const component = (name: string, extra: Record<string, unknown> = {}) =>
  ({ name, type: "container", description: "", ...extra }) as UserTemplate["components"][number];

/** A group of two with one inside the first, and an edge between the outer two. */
const template: UserTemplate = {
  id: "t1",
  name: "Saved",
  createdAt: 1,
  components: [
    component("Group", { _relX: 0, _relY: 0, width: 400, height: 240 }),
    component("Inside", { parentIndex: 0, _relX: 20, _relY: 40 }),
    component("Outside", { _relX: 500, _relY: 0, description: "kept" }),
  ],
  connections: [
    { sourceIndex: 1, targetIndex: 2, label: "calls" } as UserTemplate["connections"][0],
  ],
};

function seed() {
  const store = createTestDiagramStore();
  const diagram = store.getState().addDiagram("T", "container");
  store.getState().openDiagram(diagram.id);
  return { store, d: () => store.getState().diagrams[diagram.id]! };
}

describe("insertPattern (saved template)", () => {
  it("inserts components with fresh ids and re-links parents and edges by index", () => {
    const { store, d } = seed();
    const ids = store.getState().insertPattern(template, { x: 100, y: 100 });
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);

    const [group, inside, outside] = ids.map((id) => d().snapshot.components[id]!);
    expect(group).toMatchObject({ name: "Group", parentId: null });
    expect(inside).toMatchObject({ name: "Inside", parentId: ids[0] });
    expect(outside).toMatchObject({ name: "Outside", parentId: null, description: "kept" });
    // The saved geometry and relative positions are not left on the component.
    expect(group).not.toHaveProperty("_relX");
    expect(group).not.toHaveProperty("width");

    const connections = Object.values(d().snapshot.connections);
    expect(connections).toHaveLength(1);
    expect(connections[0]).toMatchObject({
      sourceId: ids[1],
      targetId: ids[2],
      label: "calls",
    });
    expect(connections[0]).not.toHaveProperty("sourceIndex");
  });

  it("lays the group out from the drop position, keeping a saved size", () => {
    const { store, d } = seed();
    const ids = store.getState().insertPattern(template, { x: 100, y: 100 });
    expect(d().nodeLayouts[ids[0]]).toMatchObject({ elementId: ids[0], width: 400, height: 240 });
    // Not stacked on one point.
    const xs = ids.map((id) => d().nodeLayouts[id]!.x);
    expect(new Set(xs).size).toBeGreaterThan(1);
  });

  it("gives every insert new ids, so the same template can go in twice", () => {
    const { store, d } = seed();
    store.getState().insertPattern(template, { x: 0, y: 0 });
    store.getState().insertPattern(template, { x: 0, y: 400 });
    expect(Object.keys(d().snapshot.components)).toHaveLength(6);
    expect(Object.keys(d().snapshot.connections)).toHaveLength(2);
  });

  it("is one undo step", () => {
    const { store, d } = seed();
    const before = store.getState().past.length;
    store.getState().insertPattern(template, { x: 0, y: 0 });
    expect(store.getState().past.length).toBe(before + 1);
    store.getState().undo();
    expect(Object.keys(d().snapshot.components)).toHaveLength(0);
    expect(Object.keys(d().snapshot.connections)).toHaveLength(0);
  });

  it("drops a parent index that points nowhere, to the top level", () => {
    const { store, d } = seed();
    const ids = store.getState().insertPattern(
      {
        ...template,
        components: [
          component("Bad1", { parentIndex: 9 }),
          component("Bad2", { parentIndex: -1 }),
          component("Bad3", { parentIndex: 0.5 }),
        ],
        connections: [],
      },
      { x: 0, y: 0 },
    );
    for (const id of ids) expect(d().snapshot.components[id]!.parentId).toBeNull();
  });

  it("defaults a missing description to an empty string", () => {
    const { store, d } = seed();
    const [id] = store.getState().insertPattern(
      {
        ...template,
        components: [{ name: "Bare", type: "container" } as UserTemplate["components"][number]],
        connections: [],
      },
      { x: 0, y: 0 },
    );
    expect(d().snapshot.components[id!]!.description).toBe("");
  });

  it("writes into the open version, not the base diagram, and is not a history step", () => {
    const { store, d } = seed();
    const version = store.getState().addVersion("Plan");
    store.getState().setActiveVersion(version.id);
    const before = store.getState().past.length;
    const ids = store.getState().insertPattern(template, { x: 0, y: 0 });
    expect(Object.keys(d().snapshot.components)).toHaveLength(0);
    const scene = d().versions![version.id]!;
    expect(Object.keys(scene.addedComponents).sort()).toEqual([...ids].sort());
    expect(Object.keys(scene.addedConnections)).toHaveLength(1);
    expect(Object.keys(scene.nodeLayouts)).toHaveLength(3);
    expect(store.getState().past.length).toBe(before);
  });

  it("inserts nothing and returns no ids when no diagram is open", () => {
    const store = createTestDiagramStore();
    expect(store.getState().insertPattern(template, { x: 0, y: 0 })).toEqual([]);
  });
});
