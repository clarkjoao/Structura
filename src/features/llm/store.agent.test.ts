import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The diagram in view, which an agent's render can change (ADR-0018). */
const view = vi.hoisted(() => ({ diagramId: "d1" }));

vi.mock("@/features/diagram", () => ({
  useDiagramStore: {
    getState: () => ({
      pushHistoryBoundary: () => undefined,
      updateNodeLayout: () => undefined,
      activeDiagramId: view.diagramId,
      diagrams: {
        d1: { viewport: { x: 0, y: 0, zoom: 1 } },
        d2: { viewport: { x: 0, y: 0, zoom: 1 } },
      },
    }),
  },
}));
vi.mock("sonner", () => ({ toast: { info: vi.fn() } }));
const sendOpenAIMessage = vi.fn();
vi.mock("./providers/openai", () => ({
  sendMessage: (...args: unknown[]) => sendOpenAIMessage(...args),
}));

import { ALL_SCOPES, createHostApi, type HostHandlers } from "@/features/host-api/api";
import { createDirectTransport } from "@/features/host-api/direct";
import { BRIDGE_METHODS } from "@/features/host-api/protocol";
import { setChatAgentHost } from "./agent/host";
import { namedSse, okResponse } from "./agent/sse-fixtures";
import { resetLLMStorageForTests } from "./llm-storage";
import { useLLMStore } from "./store";
import type { LLMConfig } from "./types";

const anthropic: LLMConfig = {
  mode: "direct",
  provider: "anthropic",
  apiKey: "k",
  model: "claude-sonnet-4-5-20250929",
};

const message = (events: Array<[string, unknown]>) => () => okResponse(namedSse(events));
const start = [
  "message_start",
  { type: "message_start", message: { usage: { input_tokens: 10 } } },
] as const;
const end = (reason: string, out = 4) =>
  [
    "message_delta",
    { type: "message_delta", delta: { stop_reason: reason }, usage: { output_tokens: out } },
  ] as const;
const toolUse = (id: string, name: string, json = "{}") =>
  [
    [
      "content_block_start",
      {
        type: "content_block_start",
        index: 0,
        content_block: { type: "tool_use", id, name, input: {} },
      },
    ],
    [
      "content_block_delta",
      {
        type: "content_block_delta",
        index: 0,
        delta: { type: "input_json_delta", partial_json: json },
      },
    ],
    ["content_block_stop", { type: "content_block_stop", index: 0 }],
  ] as Array<[string, unknown]>;
const say = (t: string) =>
  [
    [
      "content_block_start",
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    ],
    [
      "content_block_delta",
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: t } },
    ],
    ["content_block_stop", { type: "content_block_stop", index: 0 }],
  ] as Array<[string, unknown]>;

let responses: Array<(init: RequestInit) => Response>;
const requests: Array<Record<string, unknown>> = [];

function installHost(onLanguages?: () => void) {
  const handlers = Object.fromEntries(
    BRIDGE_METHODS.map((m) => [
      m,
      async () => {
        if (m === "languages.list") onLanguages?.();
        return m === "languages.list"
          ? [
              {
                id: "mermaid",
                label: "Mermaid",
                extensions: ["mmd"],
                builtIn: true,
                canParse: true,
                canSerialize: true,
              },
            ]
          : {};
      },
    ]),
  ) as unknown as HostHandlers;
  setChatAgentHost({
    transport: createDirectTransport(createHostApi(handlers), ALL_SCOPES),
    activeDiagram: () => ({ id: "d1", name: "Checkout" }),
  });
}

beforeEach(() => {
  localStorage.clear();
  resetLLMStorageForTests();
  sendOpenAIMessage.mockReset();
  requests.length = 0;
  responses = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      requests.push(JSON.parse(String(init.body)));
      const next = responses.shift();
      if (!next) throw new Error("no more scripted responses");
      return next(init);
    }),
  );
  installHost();
  view.diagramId = "d1";
  useLLMStore.setState({
    config: anthropic,
    activeDiagramId: "d1",
    activeThreadId: "t1",
    threadsByDiagram: {
      d1: {
        threads: [
          { id: "t1", diagramId: "d1", title: "", messages: [], createdAt: 1, updatedAt: 1 },
        ],
        activeThreadId: "t1",
      },
    },
    messages: [],
    pendingSuggestions: [],
    pendingPreviews: [],
    pendingAnalysis: null,
    streamingContent: null,
    isLoading: false,
    error: null,
  });
});

afterEach(() => {
  setChatAgentHost(null);
  vi.unstubAllGlobals();
});

const assistant = () => useLLMStore.getState().messages.find((m) => m.role === "assistant")!;

describe("the chat as an agent (ADR-0018)", () => {
  it("runs the tool loop and keeps the steps as parts (spec scenario)", async () => {
    responses = [
      message([
        [...start],
        ...say("Vou ver."),
        ...toolUse("t1", "structura_list_languages"),
        [...end("tool_use")],
      ]),
      message([[...start], ...say("Pronto."), [...end("end_turn", 6)]]),
    ];
    await useLLMStore.getState().sendMessage("what can you draw?", "CTX");

    expect(sendOpenAIMessage).not.toHaveBeenCalled();
    expect(requests).toHaveLength(2);
    // The first call offers the tools and the skill.
    const first = requests[0] as {
      tools: Array<{ name: string }>;
      system: Array<{ text: string }>;
    };
    expect(first.tools.map((t) => t.name)).toContain("structura_render");
    expect(first.system[0]!.text).toContain("structura-architect");
    expect(first.system[0]!.text).toContain('"Checkout" (d1)');
    // The second carries the tool's result.
    const second = requests[1] as {
      messages: Array<{ role: string; content: Array<Record<string, unknown>> }>;
    };
    expect(JSON.stringify(second.messages[2])).toContain("mermaid");

    const done = assistant();
    expect(done.parts).toMatchObject([
      { type: "text", step: 0, text: "Vou ver." },
      { type: "tool-call", step: 0, name: "structura_list_languages", status: "done" },
      { type: "text", step: 1, text: "Pronto." },
    ]);
    expect(done.content).toBe("Vou ver.\n\nPronto.");
    expect(done.usage).toEqual({ inputTokens: 20, outputTokens: 10 });
    expect(useLLMStore.getState()).toMatchObject({
      isLoading: false,
      error: null,
      streamingContent: null,
    });
  });

  it("remembers the tool calls of earlier turns", async () => {
    responses = [
      message([[...start], ...toolUse("t1", "structura_list_languages"), [...end("tool_use")]]),
      message([[...start], ...say("Mermaid."), [...end("end_turn")]]),
      message([[...start], ...say("Again."), [...end("end_turn")]]),
    ];
    await useLLMStore.getState().sendMessage("what can you draw?", "");
    await useLLMStore.getState().sendMessage("and again?", "");
    const third = requests[2] as {
      messages: Array<{ role: string; content: Array<Record<string, unknown>> }>;
    };
    const roles = third.messages.map(
      (m) => `${m.role}:${m.content.map((c) => c["type"]).join("+")}`,
    );
    expect(roles).toEqual([
      "user:text",
      "assistant:tool_use",
      "user:tool_result",
      "assistant:text",
      "user:text",
    ]);
  });

  it("stops on request: the model call is aborted and the turn says so (spec scenario)", async () => {
    responses = [
      (init) =>
        new Response(
          new ReadableStream({
            start(controller) {
              init.signal?.addEventListener("abort", () =>
                controller.error(new DOMException("aborted", "AbortError")),
              );
            },
          }),
          { status: 200 },
        ),
    ];
    const sending = useLLMStore.getState().sendMessage("draw", "");
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    useLLMStore.getState().stopGeneration();
    await sending;
    expect(useLLMStore.getState()).toMatchObject({ isLoading: false, error: null });
    expect(assistant().content).toBe("Stopped.");
  });

  it("keeps what it did when the model API fails afterwards, and reports the error", async () => {
    responses = [
      message([[...start], ...toolUse("t1", "structura_list_languages"), [...end("tool_use")]]),
      () => new Response("bad key", { status: 401 }),
    ];
    await useLLMStore.getState().sendMessage("draw", "");
    expect(useLLMStore.getState().error).toBe("auth");
    expect(assistant().parts).toMatchObject([{ type: "tool-call", status: "done" }]);
  });

  it("drops the empty reply when the model API fails before anything happened", async () => {
    responses = [() => new Response("nope", { status: 429 })];
    await useLLMStore.getState().sendMessage("draw", "");
    expect(useLLMStore.getState().error).toBe("rate_limit");
    expect(useLLMStore.getState().messages.map((m) => m.role)).toEqual(["user"]);
  });
});

describe("the conversation when the agent opens another diagram (ADR-0018)", () => {
  /** The tool opens another diagram, as a render into a new one does. */
  const opensD2 = () =>
    installHost(() => {
      view.diagramId = "d2";
    });

  it("is not swapped for the other diagram's thread while the turn runs, and follows it after", async () => {
    responses = [
      message([[...start], ...toolUse("t1", "structura_list_languages"), [...end("tool_use")]]),
      message([[...start], ...say("Done."), [...end("end_turn")]]),
    ];
    opensD2();
    const sending = useLLMStore.getState().sendMessage("draw", "");
    await vi.waitFor(() => expect(view.diagramId).toBe("d2"));
    // What the panel's effect does when the diagram in view changes: ignored mid-turn.
    useLLMStore.getState().loadHistoryForDiagram("d2");
    expect(useLLMStore.getState().messages.some((m) => m.role === "user")).toBe(true);
    await sending;

    const state = useLLMStore.getState();
    expect(state.activeDiagramId).toBe("d2");
    expect(state.activeThreadId).toBe("t1");
    const moved = state.threadsByDiagram["d2"]!.threads[0]!;
    expect(moved).toMatchObject({ id: "t1", diagramId: "d2" });
    expect(moved.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(moved.messages[1]!.parts).toBeDefined();
    expect(state.threadsByDiagram["d1"]!.threads).toEqual([]);
    // The panel, now on d2, finds the same conversation.
    state.loadHistoryForDiagram("d2");
    expect(useLLMStore.getState().messages.map((m) => m.role)).toEqual(["user", "assistant"]);
  });

  it("follows it when the turn fails after the agent drew", async () => {
    responses = [
      message([[...start], ...toolUse("t1", "structura_list_languages"), [...end("tool_use")]]),
      () => new Response("bad key", { status: 401 }),
    ];
    opensD2();
    await useLLMStore.getState().sendMessage("draw", "");
    expect(useLLMStore.getState().error).toBe("auth");
    expect(useLLMStore.getState().activeDiagramId).toBe("d2");
    expect(useLLMStore.getState().threadsByDiagram["d2"]!.threads[0]!.messages).toHaveLength(2);
  });

  it("stays where it is when the agent did not change the diagram", async () => {
    responses = [message([[...start], ...say("Hi."), [...end("end_turn")]])];
    await useLLMStore.getState().sendMessage("hi", "");
    expect(useLLMStore.getState().activeDiagramId).toBe("d1");
    expect(useLLMStore.getState().threadsByDiagram["d1"]!.threads).toHaveLength(1);
  });
});

describe("when the chat is not an agent (spec scenario)", () => {
  /** The old paths' own requests: the proxy's body, or an OpenAI-shaped one, never with tools. */
  it("uses the single-shot path for a custom endpoint that does not say it takes tools", async () => {
    useLLMStore.setState({
      config: {
        mode: "direct",
        provider: "custom",
        apiKey: "k",
        model: "m",
        baseUrl: "http://x/v1",
      },
    });
    responses = [
      () => okResponse('data: {"choices":[{"delta":{"content":"Hello"}}]}\n\ndata: [DONE]\n\n'),
    ];
    await useLLMStore.getState().sendMessage("hi", "");
    expect(requests).toHaveLength(1);
    expect(requests[0]).toHaveProperty("messages");
    expect(requests[0]).not.toHaveProperty("tools");
    expect(assistant().content).toBe("Hello");
    expect(assistant().parts).toBeUndefined();
  });

  it("uses it for the team proxy, whose contract has no tools", async () => {
    useLLMStore.setState({ config: { ...anthropic, mode: "proxy" } });
    responses = [
      () =>
        new Response(JSON.stringify({ message: "From the proxy" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    ];
    await useLLMStore.getState().sendMessage("hi", "");
    expect(requests).toHaveLength(1);
    expect(requests[0]).toHaveProperty("systemPrompt");
    expect(requests[0]).not.toHaveProperty("tools");
    expect(assistant().content).toBe("From the proxy");
  });

  it("uses it in an app with no host API for the chat", async () => {
    setChatAgentHost(null);
    sendOpenAIMessage.mockResolvedValue({ text: "Hello", stopReason: "stop" });
    useLLMStore.setState({
      config: { mode: "direct", provider: "openai", apiKey: "k", model: "gpt-4o" },
    });
    await useLLMStore.getState().sendMessage("hi", "");
    expect(sendOpenAIMessage).toHaveBeenCalledTimes(1);
    expect(requests).toHaveLength(0);
  });
});
