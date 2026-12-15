import { afterEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import i18n from "@/infrastructure/i18n";
import { useAgentReviewPolicy } from "@/features/host-api/review-policy";
import { AgentReviewSwitch } from "./AgentReviewSwitch";

afterEach(() => useAgentReviewPolicy.getState().setRequireReview(false));

describe("the review switch (ADR-0018)", () => {
  it("shows the user's policy and changes it", async () => {
    await i18n.changeLanguage("en");
    render(<AgentReviewSwitch />);
    const toggle = screen.getByRole("switch", { name: "Review what agents draw" });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle);
    expect(useAgentReviewPolicy.getState().requireReview).toBe(true);
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });

  it("is in Portuguese too", async () => {
    await i18n.changeLanguage("pt-BR");
    render(<AgentReviewSwitch />);
    expect(screen.getByRole("switch", { name: "Revisar o que os agentes desenham" })).toBeTruthy();
    await i18n.changeLanguage("en");
  });
});
