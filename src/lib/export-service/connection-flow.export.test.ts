import { describe, expect, it } from "vitest";
import "@/features/elements/bootstrap";
import { createTestDiagramStore } from "@/features/diagram/store/test-utils";
import { exportDrawio } from "./export-drawio";

function exported(direction?: "backward" | "bidirectional") {
  const store = createTestDiagramStore();
  const created = store.getState().addDiagram("Flow", "container");
  store.getState().openDiagram(created.id);
  const consumer = store.getState().addComponent("system", "Consumer", null, { x: 0, y: 0 });
  const kafka = store.getState().addComponent("system", "Kafka", null, { x: 400, y: 0 });
  const conn = store.getState().addConnection(consumer.id, kafka.id, "reads")!;
  if (direction) store.getState().updateConnection(conn.id, { direction });
  return exportDrawio(store.getState().diagrams[created.id], {});
}

const edgeStyle = (xml: string) => xml.match(/<mxCell[^>]*edge="1"[^>]*>/)![0];

describe("draw.io export follows the data flow", () => {
  it("draws the arrowhead at the target by default", () => {
    const style = edgeStyle(exported());
    expect(style).toContain("endArrow=block");
    expect(style).not.toContain("startArrow=block");
  });

  it("draws it at the source when the data flows backward, and none at the target", () => {
    const style = edgeStyle(exported("backward"));
    expect(style).toContain("startArrow=block");
    expect(style).toContain("endArrow=none");
  });

  it("draws both when the data flows both ways", () => {
    const style = edgeStyle(exported("bidirectional"));
    expect(style).toContain("startArrow=block");
    expect(style).toContain("endArrow=block");
  });
});
