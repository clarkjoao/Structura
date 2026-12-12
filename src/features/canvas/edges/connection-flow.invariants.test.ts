import { describe, expect, it } from "vitest";
import { createTestDiagramStore } from "@/features/diagram/store/test-utils";
import type { Connection, ConnectionDirection } from "@/features/diagram";
import { buildConnectionCountPerNode, buildEdgeHandleAssignments } from "./connectionDerivations";

/**
 * The data flow is where the arrowheads are drawn, nothing else. These tests hold that: a
 * connection that is turned around keeps its ends, its handles, its bends and its order on the
 * node, so a diagram never has to be re-laid out because an arrow changed its mind.
 */
const FLOWS: readonly (ConnectionDirection | undefined)[] = [
  undefined,
  "unidirectional",
  "backward",
  "bidirectional",
];

function setup() {
  const store = createTestDiagramStore();
  const diagram = store.getState().addDiagram("Flow", "container");
  store.getState().openDiagram(diagram.id);
  const consumer = store.getState().addComponent("system", "Consumer", null, { x: 0, y: 0 });
  const kafka = store.getState().addComponent("system", "Kafka", null, { x: 300, y: 0 });
  const conn = store.getState().addConnection(consumer.id, kafka.id, "reads")!;
  store.getState().setEdgeControlPoints(diagram.id, conn.id, [{ id: "p", x: 5, y: 6 }]);
  const active = () => store.getState().diagrams[diagram.id];
  return { store, conn, consumer, kafka, active };
}

describe("turning the arrow", () => {
  it("changes only the arrowheads of the connection", () => {
    const { store, conn, active } = setup();
    const keep = (c: Connection) => ({
      sourceId: c.sourceId,
      targetId: c.targetId,
      sourceSide: c.sourceSide,
      targetSide: c.targetSide,
      label: c.label,
    });
    const before = keep(active().snapshot.connections[conn.id]);
    const layoutBefore = JSON.stringify(active().edgeLayouts);
    const orderBefore = JSON.stringify(
      Object.values(active().snapshot.components).map((c) => c.handleOrder),
    );

    for (const direction of FLOWS) {
      store.getState().updateConnection(conn.id, { direction });
      expect(keep(active().snapshot.connections[conn.id])).toEqual(before);
      expect(JSON.stringify(active().edgeLayouts)).toBe(layoutBefore);
      expect(
        JSON.stringify(Object.values(active().snapshot.components).map((c) => c.handleOrder)),
      ).toBe(orderBefore);
    }
  });

  it("assigns the same handles whatever the flow", () => {
    const { store, conn, active } = setup();
    const assignments = () => {
      const connections = Object.values(active().snapshot.connections);
      return JSON.stringify(
        buildEdgeHandleAssignments(
          connections,
          buildConnectionCountPerNode(connections),
          active().snapshot.components,
        ),
      );
    };
    const baseline = assignments();
    for (const direction of FLOWS) {
      store.getState().updateConnection(conn.id, { direction });
      expect(assignments()).toBe(baseline);
    }
  });
});
