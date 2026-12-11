import { describe, expect, it } from "vitest";
import { createTestDiagramStore } from "../test-utils";

function setup() {
  const store = createTestDiagramStore();
  const diagram = store.getState().addDiagram("Batch", "context");
  store.getState().openDiagram(diagram.id);
  const a = store.getState().addComponent("system", "A", null, { x: 0, y: 0 });
  const b = store.getState().addComponent("system", "B", null, { x: 300, y: 0 });
  const c1 = store.getState().addConnection(a.id, b.id, "calls");
  const c2 = store.getState().addConnection(b.id, a.id, "replies");
  const ids = [c1, c2].map((c) => (typeof c === "string" ? c : c!.id));
  const conns = () =>
    store.getState().diagrams[store.getState().activeDiagramId!].snapshot.connections;
  return { store, ids, conns };
}

describe("updateConnections", () => {
  it("patches every connection and one undo restores all of them", () => {
    const { store, ids, conns } = setup();
    store.getState().updateConnection(ids[0]!, { style: { strokeWidth: 3 } });
    store.getState().updateConnections(ids, (c) => ({ style: { ...c.style, color: "#22c55e" } }));
    expect(ids.map((id) => conns()[id]?.style?.color)).toEqual(["#22c55e", "#22c55e"]);
    expect(conns()[ids[0]!]?.style?.strokeWidth).toBe(3);
    store.getState().undo();
    expect(ids.map((id) => conns()[id]?.style?.color)).toEqual([undefined, undefined]);
  });

  it("ignores unknown ids and writes no history for nothing", () => {
    const { store, ids, conns } = setup();
    store.getState().updateConnections(["nope"], { label: "x" });
    store.getState().updateConnections([ids[0]!, "nope"], { label: "x" });
    expect(conns()[ids[0]!]?.label).toBe("x");
  });
});
