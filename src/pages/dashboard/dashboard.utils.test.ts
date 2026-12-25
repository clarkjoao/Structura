import { describe, expect, it } from "vitest";
import { selectedDiagramIds } from "./dashboard.utils";

describe("selectedDiagramIds", () => {
  it("keeps only the diagrams of a mixed selection", () => {
    const diagrams = new Set(["d1", "d2"]);
    expect(selectedDiagramIds(new Set(["d1", "folder-1", "d2"]), diagrams)).toEqual(["d1", "d2"]);
    expect(selectedDiagramIds(new Set(["folder-1"]), diagrams)).toEqual([]);
  });
});
