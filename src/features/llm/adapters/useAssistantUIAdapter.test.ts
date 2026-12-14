import { beforeAll, describe, expect, it } from "vitest";
import i18n from "@/infrastructure/i18n";
import type { ChatMessage } from "../types";
import { chatMessageToThreadMessage } from "./useAssistantUIAdapter";

beforeAll(() => i18n.changeLanguage("en"));

const assistant = (extra: Partial<ChatMessage>): ChatMessage => ({
  id: "m",
  role: "assistant",
  content: "Done.",
  timestamp: 1,
  ...extra,
});

describe("a chat message in assistant-ui (ADR-0018)", () => {
  it("is one text part for a message of the single-shot path, as it was", () => {
    const m = chatMessageToThreadMessage(assistant({}));
    expect(m.content).toEqual([{ type: "text", text: "Done." }]);
    expect(m.status).toEqual({ type: "complete", reason: "stop" });
    expect(m.metadata).toMatchObject({ custom: {} });
  });

  it("maps an agent turn's parts in order, with the call's result and its artifact", () => {
    const m = chatMessageToThreadMessage(
      assistant({
        usage: { inputTokens: 100, outputTokens: 20 },
        parts: [
          { type: "text", step: 0, text: "On it." },
          {
            type: "tool-call",
            step: 0,
            id: "c1",
            name: "structura_render",
            args: { text: "x" },
            status: "done",
            result: {
              text: "Drew it.",
              proposalId: "s1",
              image: { mediaType: "image/jpeg", data: "AAA" },
            },
          },
          {
            type: "tool-call",
            step: 1,
            id: "c2",
            name: "structura_validate",
            args: {},
            status: "error",
            result: { text: "bad", isError: true },
          },
          { type: "text", step: 2, text: "Done." },
        ],
      }),
    );
    expect(m.content).toEqual([
      { type: "text", text: "On it." },
      {
        type: "tool-call",
        toolCallId: "c1",
        toolName: "structura_render",
        args: { text: "x" },
        argsText: '{"text":"x"}',
        result: "Drew it.",
        artifact: { image: { mediaType: "image/jpeg", data: "AAA" }, proposalId: "s1" },
      },
      {
        type: "tool-call",
        toolCallId: "c2",
        toolName: "structura_validate",
        args: {},
        argsText: "{}",
        result: "bad",
        isError: true,
      },
      { type: "text", text: "Done." },
    ]);
    expect(m.metadata).toMatchObject({ custom: { usage: { inputTokens: 100, outputTokens: 20 } } });
  });

  it("is running while it is the message being generated, with its call still to answer", () => {
    const m = chatMessageToThreadMessage(
      assistant({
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
      }),
      true,
    );
    expect(m.status).toEqual({ type: "running" });
    expect(m.content[0]).not.toHaveProperty("result");
  });

  it("says a call cut off in a saved thread was, rather than spinning for ever", () => {
    const m = chatMessageToThreadMessage(
      assistant({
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
      }),
    );
    expect(m.content[0]).toMatchObject({
      isError: true,
      result: "This step was interrupted before it finished.",
    });
  });

  it("leaves a user message alone", () => {
    const m = chatMessageToThreadMessage({ id: "u", role: "user", content: "draw", timestamp: 1 });
    expect(m.role).toBe("user");
    expect(m.content).toEqual([{ type: "text", text: "draw" }]);
  });
});
