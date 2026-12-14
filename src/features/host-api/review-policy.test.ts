import { afterEach, describe, expect, it } from "vitest";
import { kvGetItem } from "@/infrastructure/persistence/kvStorage";
import { effectiveReview, useAgentReviewPolicy } from "./review-policy";

afterEach(() => useAgentReviewPolicy.getState().setRequireReview(false));

describe("what a render does (ADR-0018)", () => {
  it("applies by default and when the caller asks to", () => {
    expect(effectiveReview(undefined, false)).toBe("apply");
    expect(effectiveReview("apply", false)).toBe("apply");
  });

  it("proposes when the caller asks to", () => {
    expect(effectiveReview("propose", false)).toBe("propose");
  });

  it("proposes whatever the caller asked when the user requires review (spec scenario)", () => {
    expect(effectiveReview(undefined, true)).toBe("propose");
    expect(effectiveReview("apply", true)).toBe("propose");
    expect(effectiveReview("propose", true)).toBe("propose");
  });
});

describe("the review setting", () => {
  it("is off until the user turns it on, and is kept", () => {
    expect(useAgentReviewPolicy.getState().requireReview).toBe(false);
    useAgentReviewPolicy.getState().setRequireReview(true);
    expect(useAgentReviewPolicy.getState().requireReview).toBe(true);
    expect(kvGetItem("structura:agent:requireReview")).toBe("true");
    useAgentReviewPolicy.getState().setRequireReview(false);
    expect(kvGetItem("structura:agent:requireReview")).toBe("false");
  });
});
