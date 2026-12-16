import { create } from "zustand";
import { kvGetItem, kvSetItem } from "@/infrastructure/persistence/kvStorage";
import type { ReviewMode } from "./protocol";

/**
 * The user's policy on what agents draw (ADR-0018): when on, every `diagrams.render` is left as a
 * proposal with Keep and Discard, whatever the caller asked. On until the user turns it off; kept
 * in the browser's preferences.
 */
const KEY = "structura:agent:requireReview";

interface ReviewPolicyState {
  requireReview: boolean;
  setRequireReview: (value: boolean) => void;
}

export const useAgentReviewPolicy = create<ReviewPolicyState>((set) => ({
  requireReview: kvGetItem(KEY) !== "false",
  setRequireReview: (value) => {
    kvSetItem(KEY, value ? "true" : "false");
    set({ requireReview: value });
  },
}));

/** What a render does: the user's policy wins over the caller's request. */
export function effectiveReview(
  requested: ReviewMode | undefined,
  requireReview: boolean,
): ReviewMode {
  return requireReview ? "propose" : (requested ?? "apply");
}
