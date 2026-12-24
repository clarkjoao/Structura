import { describe, expect, it } from "vitest";
import type { Folder } from "@/features/diagram";
import {
  invalidMoveTargetIds,
  selectedDiagramIds,
  topLevelSelectedFolderIds,
} from "./dashboard.utils";

describe("selectedDiagramIds", () => {
  it("keeps only the diagrams of a mixed selection", () => {
    const diagrams = new Set(["d1", "d2"]);
    expect(selectedDiagramIds(new Set(["d1", "folder-1", "d2"]), diagrams)).toEqual(["d1", "d2"]);
    expect(selectedDiagramIds(new Set(["folder-1"]), diagrams)).toEqual([]);
  });
});

const F = (id: string, parentId: string | null) => ({ id, name: id, parentId }) as Folder;
const tree: Record<string, Folder> = {
  a: F("a", null),
  b: F("b", "a"),
  c: F("c", "b"),
  x: F("x", null),
};

describe("topLevelSelectedFolderIds", () => {
  it("drops folders whose ancestor is selected too", () => {
    expect(topLevelSelectedFolderIds(["c", "a", "x", "d1"], tree)).toEqual(["a", "x"]);
    expect(topLevelSelectedFolderIds(["c", "b"], tree)).toEqual(["b"]);
  });
});

describe("invalidMoveTargetIds", () => {
  it("covers each moving folder and its descendants only", () => {
    expect([...invalidMoveTargetIds(["b"], tree)].sort()).toEqual(["b", "c"]);
    expect([...invalidMoveTargetIds(["a", "x"], tree)].sort()).toEqual(["a", "b", "c", "x"]);
    expect(invalidMoveTargetIds([], tree).size).toBe(0);
  });
});
