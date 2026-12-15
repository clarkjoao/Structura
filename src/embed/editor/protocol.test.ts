import { describe, expect, it } from "vitest";
import { EDITOR_APPLY, HOST_CALL, THEME, readHostMessage } from "./protocol";

describe("editable embed protocol", () => {
  it("reads an apply request and a theme", () => {
    expect(
      readHostMessage({ type: EDITOR_APPLY, requestId: 3, changes: { remove: ["a"] } }),
    ).toEqual({
      type: EDITOR_APPLY,
      requestId: 3,
      changes: { remove: ["a"] },
    });
    expect(readHostMessage({ type: THEME, theme: "dark" })).toEqual({ type: THEME, theme: "dark" });
  });

  it("ignores anything else", () => {
    for (const data of [
      null,
      "x",
      { type: EDITOR_APPLY, changes: {} },
      { type: EDITOR_APPLY, requestId: 1, changes: null },
      { type: THEME, theme: "blue" },
      { type: "STRUCTURA_EDITOR_SNAPSHOT", diagram: {} },
    ]) {
      expect(readHostMessage(data)).toBeNull();
    }
  });

  it("reads a host API call, leaving it to the host API to know the method", () => {
    expect(
      readHostMessage({ type: HOST_CALL, requestId: 7, method: "diagrams.list", params: {} }),
    ).toEqual({ type: HOST_CALL, requestId: 7, method: "diagrams.list", params: {} });
    expect(readHostMessage({ type: HOST_CALL, requestId: 8, method: "diagrams.delete" })).toEqual({
      type: HOST_CALL,
      requestId: 8,
      method: "diagrams.delete",
      params: undefined,
    });
    for (const data of [
      { type: HOST_CALL, method: "diagrams.list" },
      { type: HOST_CALL, requestId: "1", method: "diagrams.list" },
      { type: HOST_CALL, requestId: 1, method: 5 },
    ]) {
      expect(readHostMessage(data)).toBeNull();
    }
  });
});
