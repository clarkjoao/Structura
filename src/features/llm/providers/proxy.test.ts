import { afterEach, describe, expect, it, vi } from "vitest";
import { LLMProviderError } from "../errors";
import type { ChatMessage, LLMConfig } from "../types";
import { getProxyEndpoint, sendMessage } from "./proxy";

const config: LLMConfig = { mode: "proxy", provider: "openai", apiKey: "", model: "gpt-x" };
const messages: ChatMessage[] = [
  { id: "1", role: "user", content: "hello", timestamp: 1 },
  { id: "2", role: "assistant", content: "hi", timestamp: 2 },
];

const sse = (body: string) =>
  new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
const json = (value: unknown) =>
  new Response(JSON.stringify(value), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

function collect() {
  const chunks: string[] = [];
  return { chunks, onChunk: (c: string) => chunks.push(c) };
}

afterEach(() => vi.unstubAllGlobals());

describe("proxy provider", () => {
  it("builds one endpoint from the base URL and path whatever their slashes", () => {
    expect(getProxyEndpoint()).toMatch(/^https?:\/\/[^/]+(:\d+)?\/[^/].*$/);
    expect(getProxyEndpoint()).not.toMatch(/[^:]\/\//);
  });

  it("posts the provider, model, bare messages and system prompt", async () => {
    const fetchSpy = vi.fn(async () => json({ message: "ok" }));
    vi.stubGlobal("fetch", fetchSpy);
    await sendMessage(config, messages, "SYS", () => {});
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(getProxyEndpoint());
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      provider: "openai",
      model: "gpt-x",
      messages: [
        { role: "user", content: "hello" },
        { role: "assistant", content: "hi" },
      ],
      systemPrompt: "SYS",
    });
  });

  it("reads a plain JSON reply, emits it once and reports an unknown stop reason", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ message: "whole answer" })),
    );
    const { chunks, onChunk } = collect();
    const result = await sendMessage(config, messages, "", onChunk);
    expect(result).toEqual({ text: "whole answer", stopReason: "unknown" });
    expect(chunks).toEqual(["whole answer"]);
  });

  it("emits nothing for a JSON reply with no message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({})),
    );
    const { chunks, onChunk } = collect();
    expect(await sendMessage(config, messages, "", onChunk)).toEqual({
      text: "",
      stopReason: "unknown",
    });
    expect(chunks).toEqual([]);
  });

  it("streams OpenAI-shaped events and keeps the finish reason", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        sse(
          'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n' +
            'data: {"choices":[{"delta":{"content":"lo"},"finish_reason":"length"}]}\n\n' +
            "data: [DONE]\n\n",
        ),
      ),
    );
    const { chunks, onChunk } = collect();
    const result = await sendMessage(config, messages, "", onChunk);
    expect(result).toEqual({ text: "Hello", stopReason: "length" });
    expect(chunks).toEqual(["Hel", "lo"]);
  });

  it("accepts the other chunk shapes a proxy may forward", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        sse(
          'data: {"delta":{"text":"a"}}\n' +
            'data: {"text":"b"}\n' +
            'data: {"message":"c"}\n' +
            'data: {"choices":[{"delta":{}}]}\n',
        ),
      ),
    );
    const { chunks, onChunk } = collect();
    const result = await sendMessage(config, messages, "", onChunk);
    expect(result.text).toBe("abc");
    expect(chunks).toEqual(["a", "b", "c"]);
    expect(result.stopReason).toBe("unknown");
  });

  it("reassembles an event split across network reads", async () => {
    const encoder = new TextEncoder();
    const parts = [
      'data: {"choices":[{"del',
      'ta":{"content":"joined"},"finish_reason":"stop"}]}\n',
    ];
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const part of parts) controller.enqueue(encoder.encode(part));
        controller.close();
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } }),
      ),
    );
    const result = await sendMessage(config, messages, "", () => {});
    expect(result).toEqual({ text: "joined", stopReason: "stop" });
  });

  it("skips lines that are not data events or not JSON, and keeps going", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        sse(
          ": keep-alive\n" +
            "event: ping\n" +
            "data: {not json}\n" +
            'data: {"choices":[{"delta":{"content":"ok"}}]}\n',
        ),
      ),
    );
    const result = await sendMessage(config, messages, "", () => {});
    expect(result.text).toBe("ok");
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("returns an empty completion for an event stream with no body", async () => {
    const response = sse("");
    Object.defineProperty(response, "body", { value: null });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response),
    );
    expect(await sendMessage(config, messages, "", () => {})).toEqual({
      text: "",
      stopReason: "unknown",
    });
  });

  it("turns a failed response into a provider error carrying status and body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("slow down", { status: 429 })),
    );
    const error = await sendMessage(config, messages, "", () => {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LLMProviderError);
    expect(error).toMatchObject({ status: 429, provider: "proxy", rawMessage: "slow down" });
    expect((error as LLMProviderError).kind).toBe("rate_limit");
  });

  it("turns a network failure into a provider error without a status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    const error = await sendMessage(config, messages, "", () => {}).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: null, provider: "proxy", rawMessage: "Failed to fetch" });
    expect((error as LLMProviderError).kind).toBe("network");
  });

  it("names a non-Error rejection as an unknown network error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw "nope";
      }),
    );
    const error = await sendMessage(config, messages, "", () => {}).catch((e: unknown) => e);
    expect(error).toMatchObject({ rawMessage: "Unknown network error" });
  });
});
