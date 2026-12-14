import { describe, expect, it, vi } from "vitest";
import { LLMProviderError } from "../errors";
import type { LLMConfig } from "../types";
import { createAnthropicAdapter, toAnthropicRequest } from "./anthropic-adapter";
import { namedSse, okResponse } from "./sse-fixtures";
import type { AgentMessage, ModelEvent } from "./types";

const config: LLMConfig = { mode: "direct", provider: "anthropic", apiKey: "sk-test", model: "m" };
const signal = new AbortController().signal;

async function run(
  response: Response | Error | DOMException,
  messages: AgentMessage[] = [{ role: "user", parts: [{ type: "text", text: "hi" }] }],
) {
  const fetchImpl = vi.fn(async () => {
    if (!(response instanceof Response)) throw response;
    return response;
  });
  const adapter = createAnthropicAdapter(config, fetchImpl as unknown as typeof fetch);
  const events: ModelEvent[] = [];
  for await (const event of adapter.stream({ system: "sys", messages, tools: [], signal })) {
    events.push(event);
  }
  return { events, fetchImpl };
}

const start = (input = 12) =>
  [
    "message_start",
    { type: "message_start", message: { usage: { input_tokens: input } } },
  ] as const;
const stopDelta = (reason: string, out = 5) =>
  [
    "message_delta",
    { type: "message_delta", delta: { stop_reason: reason }, usage: { output_tokens: out } },
  ] as const;
const toolStart = (index: number, id: string, name: string) =>
  [
    "content_block_start",
    {
      type: "content_block_start",
      index,
      content_block: { type: "tool_use", id, name, input: {} },
    },
  ] as const;
const json = (index: number, partial: string) =>
  [
    "content_block_delta",
    {
      type: "content_block_delta",
      index,
      delta: { type: "input_json_delta", partial_json: partial },
    },
  ] as const;
const blockStop = (index: number) =>
  ["content_block_stop", { type: "content_block_stop", index }] as const;

describe("the Anthropic adapter (ADR-0018)", () => {
  it("streams text and reports the stop and the usage", async () => {
    const body = namedSse([
      [...start()],
      [
        "content_block_start",
        { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      ],
      [
        "content_block_delta",
        { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hel" } },
      ],
      [
        "content_block_delta",
        { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "lo" } },
      ],
      blockStop(0) as never,
      [...stopDelta("end_turn")],
    ]);
    const { events } = await run(okResponse(body));
    expect(events).toEqual([
      { type: "text", delta: "Hel" },
      { type: "text", delta: "lo" },
      { type: "stop", reason: "end", usage: { inputTokens: 12, outputTokens: 5 } },
    ]);
  });

  it("assembles a tool call from partial JSON cut mid-string", async () => {
    const body = namedSse([
      [...start()],
      [...toolStart(0, "toolu_1", "structura_render")],
      [...json(0, '{"language":"mer')],
      [...json(0, 'maid","text":"C4Con')],
      [...json(0, 'tainer"}')],
      blockStop(0) as never,
      [...stopDelta("tool_use")],
    ]);
    const { events } = await run(okResponse(body, 5));
    expect(events).toEqual([
      {
        type: "tool-call",
        id: "toolu_1",
        name: "structura_render",
        args: { language: "mermaid", text: "C4Container" },
      },
      { type: "stop", reason: "tool_use", usage: { inputTokens: 12, outputTokens: 5 } },
    ]);
  });

  it("reads a text block and two tool calls of one message", async () => {
    const body = namedSse([
      [...start()],
      [
        "content_block_start",
        { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      ],
      [
        "content_block_delta",
        { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "On it." } },
      ],
      blockStop(0) as never,
      [...toolStart(1, "a", "structura_validate")],
      [...json(1, '{"text":"x"}')],
      blockStop(1) as never,
      [...toolStart(2, "b", "structura_status")],
      blockStop(2) as never,
      [...stopDelta("tool_use")],
    ]);
    const { events } = await run(okResponse(body));
    expect(
      events.map((e) => (e.type === "tool-call" ? `${e.name}:${JSON.stringify(e.args)}` : e.type)),
    ).toEqual(["text", 'structura_validate:{"text":"x"}', "structura_status:{}", "stop"]);
  });

  it("marks arguments that were cut off as invalid, for the model to retry", async () => {
    const body = namedSse([
      [...start()],
      [...toolStart(0, "t", "structura_render")],
      [...json(0, '{"language":"merm')],
      blockStop(0) as never,
      [...stopDelta("max_tokens")],
    ]);
    const { events } = await run(okResponse(body));
    expect(events[0]).toMatchObject({
      type: "tool-call",
      args: {},
      invalid: expect.stringMatching(/not valid JSON/),
    });
    expect(events[1]).toMatchObject({ type: "stop", reason: "length" });
  });

  it("fails with the status the stream's error event stands for", async () => {
    const body = namedSse([
      [...start()],
      ["error", { type: "error", error: { type: "overloaded_error", message: "Overloaded" } }],
    ]);
    await expect(run(okResponse(body))).rejects.toMatchObject({ status: 529, kind: "server" });
  });

  it("fails with the API's status and message", async () => {
    const error = await run(new Response('{"error":"bad key"}', { status: 401 })).catch((e) => e);
    expect(error).toBeInstanceOf(LLMProviderError);
    expect(error).toMatchObject({ status: 401, kind: "auth" });
  });

  it("wraps a network failure but lets an abort through as it is", async () => {
    await expect(run(new TypeError("Failed to fetch"))).rejects.toMatchObject({
      status: null,
      kind: "network",
    });
    const abort = new DOMException("aborted", "AbortError");
    await expect(run(abort)).rejects.toBe(abort);
  });

  it("calls the Messages API from the browser with the headers it needs", async () => {
    const { fetchImpl } = await run(
      okResponse(namedSse([[...start()], [...stopDelta("end_turn")]])),
    );
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(init.headers).toMatchObject({
      "x-api-key": "sk-test",
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    });
  });
});

describe("the Anthropic request", () => {
  it("maps tools, tool calls, results, images and drops empty text", () => {
    const body = toAnthropicRequest(
      { model: "m" },
      {
        system: "sys",
        tools: [{ name: "t", description: "d", inputSchema: { type: "object", properties: {} } }],
        messages: [
          { role: "user", parts: [{ type: "text", text: "draw" }] },
          {
            role: "assistant",
            parts: [
              { type: "text", text: "" },
              { type: "tool-call", id: "c1", name: "t", args: { a: 1 } },
            ],
          },
          {
            role: "user",
            parts: [
              {
                type: "tool-result",
                id: "c1",
                name: "t",
                isError: true,
                content: [
                  { type: "text", text: "" },
                  { type: "image", mediaType: "image/png", data: "AAA" },
                ],
              },
            ],
          },
          { role: "assistant", parts: [{ type: "text", text: "" }] },
        ],
      },
    );
    expect(body.tools).toEqual([
      { name: "t", description: "d", input_schema: { type: "object", properties: {} } },
    ]);
    expect(body.messages).toEqual([
      { role: "user", content: [{ type: "text", text: "draw" }] },
      { role: "assistant", content: [{ type: "tool_use", id: "c1", name: "t", input: { a: 1 } }] },
      {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: "c1",
            is_error: true,
            content: [
              { type: "text", text: "(no output)" },
              { type: "image", source: { type: "base64", media_type: "image/png", data: "AAA" } },
            ],
          },
        ],
      },
    ]);
  });

  it("caches the system prompt, which is the same on every step", () => {
    const body = toAnthropicRequest({ model: "m" }, { system: "sys", tools: [], messages: [] });
    expect(body.system).toEqual([
      { type: "text", text: "sys", cache_control: { type: "ephemeral" } },
    ]);
  });

  it("counts cached input tokens as input", async () => {
    const body = namedSse([
      [
        "message_start",
        {
          type: "message_start",
          message: {
            usage: {
              input_tokens: 5,
              cache_creation_input_tokens: 100,
              cache_read_input_tokens: 20,
            },
          },
        },
      ],
      [...stopDelta("end_turn", 7)],
    ]);
    const { events } = await run(okResponse(body));
    expect(events[events.length - 1]).toMatchObject({
      usage: { inputTokens: 125, outputTokens: 7 },
    });
  });

  it("sends no tools key when there are none", () => {
    const body = toAnthropicRequest({ model: "m" }, { system: "s", tools: [], messages: [] });
    expect("tools" in body).toBe(false);
  });
});
