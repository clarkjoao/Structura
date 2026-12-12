import { describe, expect, it } from "vitest";
import { EdgeMarker } from "../enums";
import type { Connection } from "../model/connection.types";
import { getEffectiveConnectionStyle } from "../model/connection-defaults";
import { markerChangePatch } from "./connection-flow";

const conn = (patch: Partial<Connection> = {}): Connection => ({
  id: "e",
  sourceId: "a",
  targetId: "b",
  label: "",
  ...patch,
});
const apply = (c: Connection, patch: Partial<Connection>): Connection => ({ ...c, ...patch });

describe("markerChangePatch", () => {
  it("reads a start arrowhead on a default edge as a two-way flow", () => {
    const next = apply(conn(), markerChangePatch(conn(), "start", EdgeMarker.ArrowClosed));
    expect(next.direction).toBe("bidirectional");
    expect(next.style).toBeUndefined();
  });

  it("reads taking the target's arrowhead away, and giving one to the source, as backward", () => {
    const first = apply(conn(), markerChangePatch(conn(), "end", EdgeMarker.None));
    const next = apply(first, markerChangePatch(first, "start", EdgeMarker.ArrowClosed));
    expect(next.direction).toBe("backward");
    expect(getEffectiveConnectionStyle(next)).toMatchObject({
      markerStart: EdgeMarker.ArrowClosed,
      markerEnd: EdgeMarker.None,
    });
  });

  it("returns to the default flow and drops the pinned arrowheads", () => {
    const pinned = conn({ style: { markerStart: EdgeMarker.Arrow, markerEnd: EdgeMarker.None } });
    const next = apply(pinned, markerChangePatch(pinned, "start", EdgeMarker.None));
    // none / none is not a flow: it stays pinned. Closing the target makes it the default.
    const closed = apply(next, markerChangePatch(next, "end", EdgeMarker.ArrowClosed));
    expect(closed.direction).toBeUndefined();
    expect(closed.style).toBeUndefined();
  });

  it("keeps the rest of the style and pins an arrowhead no flow draws", () => {
    const c = conn({ style: { color: "#f00" } });
    const next = apply(c, markerChangePatch(c, "end", EdgeMarker.Arrow));
    expect(next.style).toEqual({
      color: "#f00",
      markerStart: EdgeMarker.None,
      markerEnd: EdgeMarker.Arrow,
    });
  });

  it("reads the toolbar's old spelling of the closed arrow as the closed arrow", () => {
    const old = conn({ style: { markerEnd: "arrow-closed" as EdgeMarker } });
    expect(getEffectiveConnectionStyle(old).markerEnd).toBe(EdgeMarker.ArrowClosed);
  });
});
