import { describe, expect, it, vi } from "vitest";
import type { LLMConfig } from "../types";
import { modelAdapterFor } from "./model-adapter";
import { createCustomAdapter, createOpenAIAdapter, toOpenAIMessages } from "./openai-adapter";
import { dataSse, okResponse } from "./sse-fixtures";
import type { AgentMessage, ModelAdapter, ModelEvent } from "./types";

const openai: LLMConfig = { mode: "direct", provider: "openai", apiKey: "sk-o", model: "gpt-4o" };
const custom: LLMConfig = {
  mode: "direct",
  provider: "custom",
  apiKey: "tok",
  model: "llama",
  baseUrl: "http://localhost:11434/v1/chat/completions",
  toolUse: true,
};
const signal = new AbortController().signal;
const user = (text: string): AgentMessage => ({ role: "user", parts: [{ type: "text", text }] });

async function run(
  make: (fetchImpl: typeof fetch) => ModelAdapter,
  response: Response | Error | DOMException,
  tools = [{ name: "t", description: "d", inputSchema: { type: "object" } }],
) {
  const fetchImpl = vi.fn(async () => {
    if (!(response instanceof Response)) throw response;
    return response;
  });
  const adapter = make(fetchImpl as unknown as typeof fetch);
  const events: ModelEvent[] = [];
  for await (const e of adapter.stream({ system: "sys", messages: [user("hi")], tools, signal })) {
    events.push(e);
  }
  return { events, fetchImpl };
}

const delta = (d: unknown, finish: unknown = null) => ({
  choices: [{ delta: d, finish_reason: finish }],
});
const callChunk = (index: number, call: Record<string, unknown>) =>
  delta({ tool_calls: [{ index, ...call }] });

describe("the OpenAI adapter (ADR-0018)", () => {
  it("streams text, the stop and the usage", async () => {
    const body = dataSse([
      delta({ role: "assistant", content: "" }),
      delta({ content: "Hel" }),
      delta({ content: "lo" }),
      delta({}, "stop"),
      { choices: [], usage: { prompt_tokens: 9, completion_tokens: 3 } },
    ]);
    const { events } = await run((f) => createOpenAIAdapter(openai, f), okResponse(body));
    expect(events).toEqual([
      { type: "text", delta: "Hel" },
      { type: "text", delta: "lo" },
      { type: "stop", reason: "end", usage: { inputTokens: 9, outputTokens: 3 } },
    ]);
  });

  it("assembles tool calls by index from partial arguments", async () => {
    const body = dataSse([
      callChunk(0, {
        id: "call_a",
        type: "function",
        function: { name: "structura_render", arguments: "" },
      }),
      callChunk(0, { function: { arguments: '{"language":"mer' } }),
      callChunk(1, {
        id: "call_b",
        type: "function",
        function: { name: "structura_status", arguments: "{}" },
      }),
      callChunk(0, { function: { arguments: 'maid","text":"x"}' } }),
      delta({}, "tool_calls"),
    ]);
    const { events } = await run((f) => createOpenAIAdapter(openai, f), okResponse(body, 6));
    expect(events).toEqual([
      {
        type: "tool-call",
        id: "call_a",
        name: "structura_render",
        args: { language: "mermaid", text: "x" },
      },
      { type: "tool-call", id: "call_b", name: "structura_status", args: {} },
      { type: "stop", reason: "tool_use" },
    ]);
  });

  it("takes a turn a server ended with stop as a tool turn when it made calls", async () => {
    const body = dataSse([
      callChunk(0, { id: "c", function: { name: "t", arguments: "{}" } }),
      delta({}, "stop"),
    ]);
    const { events } = await run((f) => createCustomAdapter(custom, f), okResponse(body));
    expect(events[events.length - 1]).toEqual({ type: "stop", reason: "tool_use" });
  });

  it("gives a call an id when the server sends none, and flags broken arguments", async () => {
    const body = dataSse([
      callChunk(0, { function: { name: "t", arguments: '{"a":' } }),
      delta({}, "length"),
    ]);
    const { events } = await run((f) => createCustomAdapter(custom, f), okResponse(body));
    expect(events[0]).toMatchObject({
      type: "tool-call",
      name: "t",
      args: {},
      invalid: expect.any(String),
    });
    expect((events[0] as { id: string }).id).toMatch(/^call_/);
    expect(events[1]).toMatchObject({ type: "stop", reason: "length" });
  });

  it("fails with the API's status, wraps a network error, lets an abort through", async () => {
    await expect(
      run((f) => createOpenAIAdapter(openai, f), new Response("nope", { status: 429 })),
    ).rejects.toMatchObject({ status: 429, kind: "rate_limit", provider: "openai" });
    await expect(
      run((f) => createCustomAdapter(custom, f), new TypeError("Failed to fetch")),
    ).rejects.toMatchObject({ status: null, provider: "custom" });
    const abort = new DOMException("x", "AbortError");
    await expect(run((f) => createOpenAIAdapter(openai, f), abort)).rejects.toBe(abort);
  });

  it("calls OpenAI with its key, usage and tools", async () => {
    const { fetchImpl } = await run(
      (f) => createOpenAIAdapter(openai, f),
      okResponse(dataSse([delta({}, "stop")])),
    );
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect(init.headers).toMatchObject({ Authorization: "Bearer sk-o" });
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({
      model: "gpt-4o",
      stream: true,
      max_tokens: 16000,
      stream_options: { include_usage: true },
      tools: [
        {
          type: "function",
          function: { name: "t", description: "d", parameters: { type: "object" } },
        },
      ],
    });
  });

  it("calls a custom endpoint with its own header and extras, and no usage option", async () => {
    const config = {
      ...custom,
      authHeader: "x-api-key",
      extraHeaders: { "X-Org": "acme" },
      extraParams: { temperature: 0.2 },
    };
    const { fetchImpl } = await run(
      (f) => createCustomAdapter(config, f),
      okResponse(dataSse([delta({}, "stop")])),
      [],
    );
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(custom.baseUrl);
    expect(init.headers).toMatchObject({ "x-api-key": "tok", "X-Org": "acme" });
    const body = JSON.parse(String(init.body));
    expect(body.temperature).toBe(0.2);
    expect("stream_options" in body).toBe(false);
    expect("tools" in body).toBe(false);
  });
});

describe("the OpenAI messages", () => {
  const turn: AgentMessage[] = [
    user("draw"),
    {
      role: "assistant",
      parts: [{ type: "tool-call", id: "c1", name: "structura_screenshot", args: { id: "d" } }],
    },
    {
      role: "user",
      parts: [
        {
          type: "tool-result",
          id: "c1",
          name: "structura_screenshot",
          content: [
            { type: "text", text: "ok" },
            { type: "image", mediaType: "image/png", data: "AAA" },
          ],
        },
      ],
    },
  ];

  it("puts a call on the assistant message and its result in a tool message, an image after it", () => {
    expect(toOpenAIMessages("sys", turn, true)).toEqual([
      { role: "system", content: "sys" },
      { role: "user", content: "draw" },
      {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: "c1",
            type: "function",
            function: { name: "structura_screenshot", arguments: '{"id":"d"}' },
          },
        ],
      },
      { role: "tool", tool_call_id: "c1", content: "ok\n(image: see the next message)" },
      {
        role: "user",
        content: [
          { type: "text", text: "Image returned by structura_screenshot:" },
          { type: "image_url", image_url: { url: "data:image/png;base64,AAA" } },
        ],
      },
    ]);
  });

  it("says an image was not sent when the model cannot read one", () => {
    const messages = toOpenAIMessages("sys", turn, false);
    expect(messages[3]).toEqual({
      role: "tool",
      tool_call_id: "c1",
      content: "ok\n(image not sent)",
    });
    expect(messages).toHaveLength(4);
  });
});

describe("which adapter a connection gets (ADR-0018)", () => {
  it("is native for Anthropic and OpenAI, and for a custom endpoint that says so", () => {
    expect(modelAdapterFor({ ...openai, provider: "anthropic" })?.supports).toEqual({
      tools: true,
      images: true,
    });
    expect(modelAdapterFor(openai)?.supports).toEqual({ tools: true, images: true });
    expect(modelAdapterFor(custom)?.supports).toEqual({ tools: true, images: false });
    expect(modelAdapterFor({ ...custom, imageInput: true })?.supports.images).toBe(true);
  });

  it("is none for a custom endpoint that does not say so, and for the team proxy (spec scenario)", () => {
    expect(modelAdapterFor({ ...custom, toolUse: false })).toBeNull();
    expect(modelAdapterFor({ ...custom, toolUse: undefined })).toBeNull();
    expect(modelAdapterFor({ ...openai, mode: "proxy" })).toBeNull();
    expect(modelAdapterFor({ ...custom, baseUrl: undefined })).toBeNull();
  });
});
