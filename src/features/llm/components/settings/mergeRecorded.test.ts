import { describe, expect, it } from "vitest";
import { mergeRecorded } from "./mergeRecorded";

describe("mergeRecorded", () => {
  it("keeps what the list inferred when the test learned nothing about it", () => {
    expect(
      mergeRecorded({ model: "m", tools: true, images: true }, { model: "m", images: true }),
    ).toEqual({
      model: "m",
      tools: true,
      images: true,
    });
  });

  it("lets what the test found replace what was inferred, and marks it tested", () => {
    expect(
      mergeRecorded({ model: "m", tools: true }, { model: "m", tools: false, tested: true }),
    ).toEqual({ model: "m", tools: false, tested: true });
  });

  it("does not carry capabilities over from another model", () => {
    expect(
      mergeRecorded({ model: "a", tools: true, images: true }, { model: "b", images: false }),
    ).toEqual({
      model: "b",
      images: false,
    });
  });

  it("takes the test's result when nothing was recorded", () => {
    expect(mergeRecorded(undefined, { model: "m", images: true })).toEqual({
      model: "m",
      images: true,
    });
  });
});
