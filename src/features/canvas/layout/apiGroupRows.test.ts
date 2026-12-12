import { describe, expect, it } from "vitest";
import type { Component } from "@/features/diagram/model/component.types";
import {
  API_GROUP_ENDPOINT_H,
  API_GROUP_FRAME_W,
  API_GROUP_HEADER_H,
} from "@/features/diagram/model/layout.constants";
import { apiGroupRowLayouts } from "./apiGroupRows";

const comp = (id: string, type: string, parentId: string | null = null) =>
  ({ id, type, parentId, name: id, description: "" }) as unknown as Component;

describe("apiGroupRowLayouts", () => {
  const components = {
    g: comp("g", "api-group"),
    a: comp("a", "endpoint", "g"),
    b: comp("b", "endpoint", "g"),
    loose: comp("loose", "endpoint", "box"),
    box: comp("box", "container"),
  };

  it("puts the rows under the header, in their current order, full width", () => {
    const nodeLayouts = {
      a: { elementId: "a", x: 12, y: 92 },
      b: { elementId: "b", x: 12, y: 48 },
    };
    expect(apiGroupRowLayouts(components, nodeLayouts)).toEqual([
      {
        elementId: "b",
        x: 0,
        y: API_GROUP_HEADER_H,
        width: API_GROUP_FRAME_W,
        height: API_GROUP_ENDPOINT_H,
      },
      {
        elementId: "a",
        x: 0,
        y: API_GROUP_HEADER_H + API_GROUP_ENDPOINT_H,
        width: API_GROUP_FRAME_W,
        height: API_GROUP_ENDPOINT_H,
      },
    ]);
  });

  it("leaves an endpoint outside an api-group alone", () => {
    const ids = apiGroupRowLayouts(components, {}).map((layout) => layout.elementId);
    expect(ids).not.toContain("loose");
  });
});
