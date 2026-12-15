import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import i18n from "@/infrastructure/i18n";
import { useLLMStore } from "../store";
import type { PendingSuggestion } from "../types";
import { ToolCallView } from "./ToolCallView";

type Props = Parameters<typeof ToolCallView>[0];
const view = (props: Partial<Props>) =>
  render(
    <ToolCallView
      {...({ toolName: "structura_render", args: {}, ...props } as unknown as Props)}
    />,
  );

const suggestion = (status: PendingSuggestion["status"]): PendingSuggestion => ({
  id: "s1",
  messageId: "",
  patch: { id: "s1", description: "Agent drew “Orders”", actions: [] },
  status,
});

beforeEach(async () => {
  await i18n.changeLanguage("en");
  useLLMStore.setState({ pendingSuggestions: [] });
});
afterEach(() => vi.restoreAllMocks());

describe("a step of an agent turn (ADR-0018)", () => {
  it("shows which tool is running, and about what", () => {
    view({ args: { newDiagramName: "Orders" } });
    expect(screen.getByText("Drew")).toBeTruthy();
    expect(screen.getByText("Orders")).toBeTruthy();
    expect(screen.getByLabelText("Running")).toBeTruthy();
  });

  it("shows what a finished call said, with the rest folded away", () => {
    view({
      result: 'Drew into "Orders" (d1): 3 elements.\n\nProblems:\n- INFO MMD_C4_CATALOG_SERVICE',
    });
    expect(screen.getByText('Drew into "Orders" (d1): 3 elements.')).toBeTruthy();
    expect(screen.queryByLabelText("Running")).toBeNull();
    expect(screen.getByText("Details")).toBeTruthy();
    expect(screen.getByText(/MMD_C4_CATALOG_SERVICE/)).toBeTruthy();
  });

  it("marks a failed call as one", () => {
    const { container } = view({
      toolName: "structura_validate",
      isError: true,
      result: "- ERROR MMD_C4_UNREAD_LINE line 2",
    });
    expect(screen.getByText("Validated the text")).toBeTruthy();
    expect(container.querySelector('[data-tool="structura_validate"]')?.className).toContain(
      "destructive",
    );
  });

  it("shows the screenshot the model looked at", () => {
    view({
      toolName: "structura_screenshot",
      result: "A screenshot was taken.",
      artifact: { image: { mediaType: "image/jpeg", data: "AAA" } },
    });
    const img = screen.getByAltText("Screenshot of the diagram");
    expect(img.getAttribute("src")).toBe("data:image/jpeg;base64,AAA");
  });

  it("falls back to the tool's own name for one it does not know", () => {
    view({ toolName: "some_other_tool", result: "ok" });
    expect(screen.getByText("some_other_tool")).toBeTruthy();
  });

  it("is in Portuguese too", async () => {
    await i18n.changeLanguage("pt-BR");
    view({ toolName: "structura_screenshot", result: "ok" });
    expect(screen.getByText("Olhou o diagrama")).toBeTruthy();
  });
});

describe("a proposal in the chat (spec scenario)", () => {
  const proposed = { artifact: { proposalId: "s1" }, result: "Drew it." };

  it("offers Keep and Discard while it is pending, wired to the same suggestion as the canvas", () => {
    const accept = vi.fn();
    const reject = vi.fn();
    useLLMStore.setState({
      pendingSuggestions: [suggestion("pending")],
      acceptSuggestion: accept,
      rejectSuggestion: reject,
    });
    view(proposed);
    expect(screen.getByText("Awaiting your review")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(accept).toHaveBeenCalledWith("s1");
    expect(reject).toHaveBeenCalledWith("s1");
  });

  it("says what was decided once it is", () => {
    useLLMStore.setState({ pendingSuggestions: [suggestion("accepted")] });
    const { unmount } = view(proposed);
    expect(screen.getByText("Kept")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Keep" })).toBeNull();
    unmount();
    useLLMStore.setState({ pendingSuggestions: [suggestion("rejected")] });
    view(proposed);
    expect(screen.getByText("Discarded")).toBeTruthy();
  });

  it("shows nothing for a proposal the session no longer knows (a reopened thread)", () => {
    view(proposed);
    expect(screen.queryByText("Awaiting your review")).toBeNull();
    expect(screen.queryByText("Kept")).toBeNull();
  });
});
