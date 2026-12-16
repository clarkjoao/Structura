import { describe, expect, it } from "vitest";
import type { Diagram } from "@/features/diagram";
import { buildContextualSuggestions } from "./suggestions";

const emptyDiagram: Diagram = {
  id: "d1",
  name: "Test",
  level: "context",
  createdAt: 0,
  updatedAt: 0,
  snapshot: { components: {}, connections: {}, flows: {}, iconLibrary: {} },
  nodeLayouts: {},
  edgeLayouts: {},
  viewport: { x: 0, y: 0, zoom: 1 },
};

describe("the chat's first suggestions", () => {
  it("offers to draw when there is no diagram or nothing in it", () => {
    expect(buildContextualSuggestions(null).map((s) => s.id)).toEqual(["draw"]);
    expect(buildContextualSuggestions(emptyDiagram).map((s) => s.id)).toEqual(["draw"]);
  });
});
