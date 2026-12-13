import { describe, expect, it } from "vitest";
import { EdgeMarker } from "../enums";
import type { Connection } from "./connection.types";
import { getEffectiveConnectionStyle } from "./connection-defaults";

const conn = (patch: Partial<Connection> = {}): Connection => ({
  id: "e",
  sourceId: "a",
  targetId: "b",
  label: "",
  ...patch,
});

describe("data flow as arrowheads", () => {
  it("draws the arrowhead at the target by default", () => {
    expect(getEffectiveConnectionStyle(conn())).toMatchObject({
      markerStart: EdgeMarker.None,
      markerEnd: EdgeMarker.ArrowClosed,
    });
    expect(getEffectiveConnectionStyle(conn({ direction: "unidirectional" }))).toMatchObject({
      markerStart: EdgeMarker.None,
      markerEnd: EdgeMarker.ArrowClosed,
    });
  });

  it("draws it at the source when the data flows backward", () => {
    expect(getEffectiveConnectionStyle(conn({ direction: "backward" }))).toMatchObject({
      markerStart: EdgeMarker.ArrowClosed,
      markerEnd: EdgeMarker.None,
    });
  });

  it("draws both ends when the data flows both ways", () => {
    expect(getEffectiveConnectionStyle(conn({ direction: "bidirectional" }))).toMatchObject({
      markerStart: EdgeMarker.ArrowClosed,
      markerEnd: EdgeMarker.ArrowClosed,
    });
  });

  it("lets an arrowhead set by hand win over the flow", () => {
    const style = getEffectiveConnectionStyle(
      conn({ direction: "backward", style: { markerEnd: EdgeMarker.ArrowClosed } }),
    );
    expect(style.markerEnd).toBe(EdgeMarker.ArrowClosed);
    expect(style.markerStart).toBe(EdgeMarker.ArrowClosed);
  });

  it("draws a direction it does not know as one toward the target, without throwing", () => {
    const unknown = conn({ direction: "something-new" as Connection["direction"] });
    expect(getEffectiveConnectionStyle(unknown)).toMatchObject({
      markerStart: EdgeMarker.None,
      markerEnd: EdgeMarker.ArrowClosed,
    });
  });
});
