import { describe, expect, it } from "vitest";
import type { ChatMessage } from "../types";
import { createPartsBuilder, toAgentHistory } from "./chat-parts";

const msg = (
  role: "user" | "assistant",
  content: string,
  extra: Partial<ChatMessage> = {},
): ChatMessage => ({
  id: crypto.randomUUID(),
  role,
  content,
  timestamp: 0,
  ...extra,
});

describe("building an agent turn's parts", () => {
  it("keeps the text of each step and the state of each call", () => {
    const b = createPartsBuilder();
    b.setStep(0);
    b.setText("On");
    b.setText("On it.");
    b.toolStart({ id: "c1", name: "structura_render", args: { text: "x" } });
    b.toolEnd("c1", { text: "drew it" });
    b.setStep(1);
    b.toolStart({ id: "c2", name: "structura_screenshot", args: {} });
    b.toolEnd("c2", { text: "bad", isError: true });
    b.setStep(2);
    b.setText("Done.");
    expect(b.parts).toEqual([
      { type: "text", step: 0, text: "On it." },
      {
        type: "tool-call",
        step: 0,
        id: "c1",
        name: "structura_render",
        args: { text: "x" },
        status: "done",
        result: { text: "drew it" },
      },
      {
        type: "tool-call",
        step: 1,
        id: "c2",
        name: "structura_screenshot",
        args: {},
        status: "error",
        result: { text: "bad", isError: true },
      },
      { type: "text", step: 2, text: "Done." },
    ]);
    expect(b.content()).toBe("On it.\n\nDone.");
  });

  it("makes no text part for no text", () => {
    const b = createPartsBuilder();
    b.setText("");
    expect(b.parts).toEqual([]);
  });
});

describe("the thread as model messages", () => {
  it("is the text of a message of the single-shot path, and skips an empty one", () => {
    expect(
      toAgentHistory([msg("user", "hi"), msg("assistant", "hello"), msg("assistant", "  ")]),
    ).toEqual([
      { role: "user", parts: [{ type: "text", text: "hi" }] },
      { role: "assistant", parts: [{ type: "text", text: "hello" }] },
    ]);
  });

  it("rebuilds an agent turn step by step, calls then their results", () => {
    const turn = msg("assistant", "x", {
      parts: [
        { type: "text", step: 0, text: "On it." },
        {
          type: "tool-call",
          step: 0,
          id: "c1",
          name: "structura_render",
          args: { a: 1 },
          status: "done",
          result: { text: "drew it" },
        },
        {
          type: "tool-call",
          step: 0,
          id: "c2",
          name: "structura_status",
          args: {},
          status: "error",
          result: { text: "no", isError: true },
        },
        { type: "text", step: 1, text: "Done." },
      ],
    });
    expect(toAgentHistory([msg("user", "draw"), turn, msg("user", "thanks")])).toEqual([
      { role: "user", parts: [{ type: "text", text: "draw" }] },
      {
        role: "assistant",
        parts: [
          { type: "text", text: "On it." },
          { type: "tool-call", id: "c1", name: "structura_render", args: { a: 1 } },
          { type: "tool-call", id: "c2", name: "structura_status", args: {} },
        ],
      },
      {
        role: "user",
        parts: [
          {
            type: "tool-result",
            id: "c1",
            name: "structura_render",
            content: [{ type: "text", text: "drew it" }],
          },
          {
            type: "tool-result",
            id: "c2",
            name: "structura_status",
            content: [{ type: "text", text: "no" }],
            isError: true,
          },
        ],
      },
      { role: "assistant", parts: [{ type: "text", text: "Done." }] },
      { role: "user", parts: [{ type: "text", text: "thanks" }] },
    ]);
  });

  it("answers a call that never finished as an error, so the thread stays valid", () => {
    const turn = msg("assistant", "", {
      parts: [
        {
          type: "tool-call",
          step: 0,
          id: "c1",
          name: "structura_render",
          args: {},
          status: "running",
        },
      ],
    });
    const out = toAgentHistory([msg("user", "draw"), turn]);
    expect(out[2]).toMatchObject({
      role: "user",
      parts: [
        {
          type: "tool-result",
          id: "c1",
          isError: true,
          content: [{ type: "text", text: expect.stringMatching(/interrupted/) }],
        },
      ],
    });
  });

  it("does not resend the image of an earlier turn, and says there was one", () => {
    const turn = msg("assistant", "", {
      parts: [
        {
          type: "tool-call",
          step: 0,
          id: "c1",
          name: "structura_screenshot",
          args: {},
          status: "done",
          result: {
            text: "A screenshot was taken.",
            image: { mediaType: "image/jpeg", data: "AAA" },
          },
        },
      ],
    });
    const result = toAgentHistory([turn])[1]!.parts[0]!;
    expect(JSON.stringify(result)).not.toContain("AAA");
    expect(JSON.stringify(result)).toContain("not resent");
  });
});
