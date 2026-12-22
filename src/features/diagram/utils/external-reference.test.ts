import { describe, expect, it } from "vitest";
import { isBrokenReference, resolveExternalReference } from "./external-reference";

const target = { snapshot: { components: { c1: {} } } } as never;
const lookup = (id: string) => (id === "d1" ? target : undefined);

describe("resolveExternalReference", () => {
  it("is unlinked with no diagram", () => {
    expect(resolveExternalReference({ referenceDiagramId: "" }, lookup)).toBe("unlinked");
  });
  it("is ok for an existing diagram, with or without an element", () => {
    expect(resolveExternalReference({ referenceDiagramId: "d1" }, lookup)).toBe("ok");
    expect(
      resolveExternalReference({ referenceDiagramId: "d1", linkedElementId: "c1" }, lookup),
    ).toBe("ok");
  });
  it("flags a deleted diagram", () => {
    const s = resolveExternalReference({ referenceDiagramId: "gone" }, lookup);
    expect(s).toBe("missing-diagram");
    expect(isBrokenReference(s)).toBe(true);
  });
  it("flags a deleted element", () => {
    const s = resolveExternalReference(
      { referenceDiagramId: "d1", linkedElementId: "nope" },
      lookup,
    );
    expect(s).toBe("missing-element");
    expect(isBrokenReference(s)).toBe(true);
  });
  it("does not call unlinked or ok broken", () => {
    expect(isBrokenReference("unlinked")).toBe(false);
    expect(isBrokenReference("ok")).toBe(false);
  });
});
