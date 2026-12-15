import { describe, expect, it, vi } from "vitest";
import { LLMProviderError } from "../errors";
import type { LLMConfig } from "../types";
import { modelAdapterFor, OPENAI_RESPONSES_ENABLED } from "./model-adapter";
import {
  createOpenAIResponsesAdapter,
  toResponsesInput,
  toResponsesTools,
} from "./openai-responses-adapter";
import { namedSse, okResponse } from "./sse-fixtures";
import type { AgentMessage, ModelEvent } from "./types";

/**
 * The streams below follow the event shapes the Responses API documents. They are not recordings:
 * no key was available to record one, which is why the adapter ships off (see model-adapter.ts).
 */
const openai: LLMConfig = { mode: "direct", provider: "openai", apiKey: "sk-o", model: "gpt-5" };
const signal = new AbortController().signal;
const user = (text: string): AgentMessage => ({ role: "user", parts: [{ type: "text", text }] });
const tool = { name: "structura_status", description: "d", inputSchema: { type: "object" } };

async function run(body: string | Response, messages: AgentMessage[] = [user("hi")]) {
  const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) =>
    typeof body === "string" ? okResponse(body) : body,
  );
  const adapter = createOpenAIResponsesAdapter(openai, fetchImpl as unknown as typeof fetch);
  const events: ModelEvent[] = [];
  for await (const e of adapter.stream({ system: "sys", messages, tools: [tool], signal })) {
    events.push(e);
  }
  return { events, fetchImpl };
}

describe("the OpenAI Responses adapter (ADR-0019)", () => {
  it("streams text, the stop and the usage", async () => {
    const body = namedSse([
      ["response.created", { type: "response.created", response: {} }],
      ["response.output_text.delta", { type: "response.output_text.delta", delta: "Hel" }],
      ["response.output_text.delta", { type: "response.output_text.delta", delta: "lo" }],
      [
        "response.completed",
        {
          type: "response.completed",
          response: { status: "completed", usage: { input_tokens: 9, output_tokens: 3 } },
        },
      ],
    ]);
    const { events } = await run(body);
    expect(events).toEqual([
      { type: "text", delta: "Hel" },
      { type: "text", delta: "lo" },
      { type: "stop", reason: "end", usage: { inputTokens: 9, outputTokens: 3 } },
    ]);
  });

  it("emits a function call from its finished item and stops for the tool", async () => {
    const body = namedSse([
      [
        "response.output_item.done",
        {
          type: "response.output_item.done",
          output_index: 0,
          item: {
            type: "function_call",
            call_id: "call_1",
            name: "structura_status",
            arguments: '{"a":1}',
          },
        },
      ],
      ["response.completed", { type: "response.completed", response: { status: "completed" } }],
    ]);
    const { events } = await run(body);
    expect(events).toEqual([
      { type: "tool-call", id: "call_1", name: "structura_status", args: { a: 1 } },
      { type: "stop", reason: "tool_use" },
    ]);
  });

  it("orders several calls by output index and flags unparseable arguments", async () => {
    const item = (index: number, args: string) => [
      "response.output_item.done",
      {
        type: "response.output_item.done",
        output_index: index,
        item: { type: "function_call", call_id: `c${index}`, name: "t", arguments: args },
      },
    ];
    const body = namedSse([
      item(1, "{bad") as [string, unknown],
      item(0, "{}") as [string, unknown],
      ["response.completed", { type: "response.completed", response: {} }],
    ]);
    const { events } = await run(body);
    expect(
      events.filter((e) => e.type === "tool-call").map((e) => (e as { id: string }).id),
    ).toEqual(["c0", "c1"]);
    expect(events.find((e) => e.type === "tool-call" && e.id === "c1")).toHaveProperty("invalid");
  });

  it("reports a response cut at the output ceiling as length", async () => {
    const body = namedSse([
      [
        "response.incomplete",
        {
          type: "response.incomplete",
          response: { incomplete_details: { reason: "max_output_tokens" } },
        },
      ],
    ]);
    const { events } = await run(body);
    expect(events[events.length - 1]).toMatchObject({ type: "stop", reason: "length" });
  });

  it("raises a failed response and an error event as provider errors", async () => {
    const failed = namedSse([
      ["response.failed", { type: "response.failed", response: { error: { message: "boom" } } }],
    ]);
    await expect(run(failed)).rejects.toBeInstanceOf(LLMProviderError);
    const errored = namedSse([["error", { type: "error", message: "bad" }]]);
    await expect(run(errored)).rejects.toBeInstanceOf(LLMProviderError);
  });

  it("raises an HTTP failure with its status", async () => {
    await expect(run(new Response("no", { status: 401 }))).rejects.toMatchObject({ status: 401 });
  });

  it("asks for a stateless streamed call with the system as instructions and flat tools", async () => {
    const { fetchImpl } = await run(namedSse([]));
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("https://api.openai.com/v1/responses");
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({ model: "gpt-5", instructions: "sys", stream: true, store: false });
    expect(body.tools).toEqual(toResponsesTools([tool]));
    expect(body.tools).toEqual([
      {
        type: "function",
        name: "structura_status",
        description: "d",
        parameters: { type: "object" },
      },
    ]);
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer sk-o");
  });
});

describe("toResponsesInput", () => {
  it("maps text, calls, outputs and images", () => {
    const messages: AgentMessage[] = [
      user("draw"),
      {
        role: "assistant",
        parts: [
          { type: "text", text: "ok" },
          { type: "tool-call", id: "c1", name: "shot", args: { id: "d" } },
        ],
      },
      {
        role: "user",
        parts: [
          {
            type: "tool-result",
            id: "c1",
            name: "shot",
            content: [
              { type: "text", text: "done" },
              { type: "image", mediaType: "image/jpeg", data: "AAA" },
            ],
          },
        ],
      },
    ];
    expect(toResponsesInput(messages, true)).toEqual([
      { role: "user", content: [{ type: "input_text", text: "draw" }] },
      { role: "assistant", content: [{ type: "output_text", text: "ok" }] },
      { type: "function_call", call_id: "c1", name: "shot", arguments: '{"id":"d"}' },
      {
        type: "function_call_output",
        call_id: "c1",
        output: "done\n(image: see the next message)",
      },
      {
        role: "user",
        content: [
          { type: "input_text", text: "Image returned by shot:" },
          { type: "input_image", image_url: "data:image/jpeg;base64,AAA" },
        ],
      },
    ]);
  });

  it("says an image was not sent when images are off", () => {
    const out = toResponsesInput(
      [
        {
          role: "user",
          parts: [
            {
              type: "tool-result",
              id: "c",
              name: "n",
              content: [{ type: "image", mediaType: "image/png", data: "x" }],
            },
          ],
        },
      ],
      false,
    );
    expect(out).toEqual([
      { type: "function_call_output", call_id: "c", output: "(image not sent)" },
    ]);
  });
});

describe("choosing the Responses adapter", () => {
  it("is off by default, until a live check", () => {
    expect(OPENAI_RESPONSES_ENABLED).toBe(false);
  });

  it("is used for the OpenAI provider only when asked, and for no other provider", async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      calls.push(url);
      return new Response("", { status: 400 });
    }) as unknown as typeof fetch;
    const drain = async (config: LLMConfig, responses: boolean) => {
      const adapter = modelAdapterFor(config, fetchImpl, { openaiResponses: responses });
      for await (const _ of adapter?.stream({
        system: "",
        messages: [user("x")],
        tools: [],
        signal,
      }) ?? []) {
        void _;
      }
    };
    await drain(openai, true).catch(() => undefined);
    await drain(openai, false).catch(() => undefined);
    await drain(
      { ...openai, provider: "custom", baseUrl: "http://x/v1/chat/completions", toolUse: true },
      true,
    ).catch(() => undefined);
    expect(calls[0]).toBe("https://api.openai.com/v1/responses");
    expect(calls[1]).toBe("https://api.openai.com/v1/chat/completions");
    expect(calls[2]).toBe("http://x/v1/chat/completions");
  });
});
