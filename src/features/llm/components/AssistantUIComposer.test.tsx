import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AssistantUIComposer } from "./AssistantUIComposer";

vi.mock("@/features/canvas/chat/useMentionSearch", () => ({
  useMentionSearch: () => ({ search: () => [] }),
}));

const box = () => screen.getByRole("textbox") as HTMLTextAreaElement;
const send = () => fireEvent.keyDown(box(), { key: "Enter", ctrlKey: true });

describe("AssistantUIComposer", () => {
  it("empties the box the moment the message is sent, while the turn is still running", async () => {
    let finish: () => void = () => undefined;
    const onSend = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<AssistantUIComposer onSend={onSend} isLoading={false} />);
    fireEvent.change(box(), { target: { value: "desenhe o checkout" } });
    await act(async () => send());
    expect(onSend).toHaveBeenCalledWith("desenhe o checkout", []);
    expect(box().value).toBe("");
    await act(async () => finish());
    expect(box().value).toBe("");
  });

  it("gives the text back when the send itself fails", async () => {
    const onSend = vi.fn(() => Promise.reject(new Error("boom")));
    render(<AssistantUIComposer onSend={onSend} isLoading={false} />);
    fireEvent.change(box(), { target: { value: "tente de novo" } });
    await act(async () => send());
    expect(box().value).toBe("tente de novo");
  });
});
