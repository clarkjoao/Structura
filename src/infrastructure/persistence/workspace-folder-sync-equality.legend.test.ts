import { describe, expect, it } from "vitest";
import type { Diagram } from "@/features/diagram";
import { diagramsEqualForFolderSync } from "./workspace-folder-sync-equality";

const base = {
  id: "d",
  name: "D",
  level: "context",
  createdAt: 1,
  updatedAt: 2,
  snapshot: { components: {}, connections: {}, flows: {}, iconLibrary: {} },
  nodeLayouts: {},
  edgeLayouts: {},
  viewport: { x: 0, y: 0, zoom: 1 },
} as unknown as Diagram;

describe("folder sync: legend settings", () => {
  it("a changed showLegend or legend override is a change to write", () => {
    expect(diagramsEqualForFolderSync(base, { ...base, showLegend: false })).toBe(false);
    expect(
      diagramsEqualForFolderSync(base, { ...base, legendOverrides: { k: { label: "x" } } }),
    ).toBe(false);
  });
});
