import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const providers = vi.hoisted(() => ({
  openai: vi.fn(),
  anthropic: vi.fn(),
  proxy: vi.fn(),
  custom: vi.fn(),
}));
vi.mock("./providers/openai", () => ({ sendMessage: providers.openai }));
vi.mock("./providers/anthropic", () => ({ sendMessage: providers.anthropic }));
vi.mock("./providers/proxy", () => ({ sendMessage: providers.proxy }));
vi.mock("./providers/custom", () => ({ sendMessage: providers.custom }));
vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn() } }));

import { useDiagramStore } from "@/features/diagram/store/diagram.store";
import { registerBuiltInDiagramKinds } from "@/features/diagram-kinds/bootstrap";
import { createKindDiagram } from "@/features/diagram-kinds/actions";
import { setChatAgentHost } from "./agent/host";
import { LLMProviderError } from "./errors";
import { resetLLMStorageForTests } from "./llm-storage";
import { useLLMStore } from "./store";
import type { LLMConfig } from "./types";

registerBuiltInDiagramKinds();

const direct = (provider: LLMConfig["provider"]): LLMConfig => ({
  mode: "direct",
  provider,
  apiKey: "k",
  model: "m",
});

const reply = (text: string) => ({ text, usage: undefined });
const envelope = (message: string, actions: unknown[] | null) =>
  JSON.stringify({
    message,
    patch: actions ? { id: "p1", description: "d", actions } : null,
  });

const components = () => {
  const s = useDiagramStore.getState();
  return Object.values(s.diagrams[s.activeDiagramId!]!.snapshot.components);
};
const connections = () => {
  const s = useDiagramStore.getState();
  return Object.values(s.diagrams[s.activeDiagramId!]!.snapshot.connections);
};

beforeEach(() => {
  localStorage.clear();
  resetLLMStorageForTests();
  setChatAgentHost(null);
  Object.values(providers).forEach((p) => p.mockReset());
  const { diagram } = createKindDiagram({ name: "Chat", level: "context", kindId: null });
  useDiagramStore.getState().openDiagram(diagram.id);
  useLLMStore.setState({
    config: direct("openai"),
    messages: [],
    pendingSuggestions: [],
    pendingPreviews: [],
    pendingAnalysis: null,
    streamingContent: null,
    isLoading: false,
    error: null,
    activeDiagramId: null,
  });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());

const last = () => {
  const all = useLLMStore.getState().messages;
  return all[all.length - 1]!;
};

describe("sendMessage (single-shot path)", () => {
  it("ignores a blank message without calling the provider", async () => {
    await useLLMStore.getState().sendMessage("   ", "ctx");
    expect(providers.openai).not.toHaveBeenCalled();
    expect(useLLMStore.getState().messages).toEqual([]);
  });

  it("routes to the provider the config names", async () => {
    providers.anthropic.mockResolvedValue(reply("hi"));
    providers.custom.mockResolvedValue(reply("hi"));
    providers.proxy.mockResolvedValue(reply("hi"));

    useLLMStore.setState({ config: direct("anthropic") });
    await useLLMStore.getState().sendMessage("a", "ctx");
    useLLMStore.setState({ config: direct("custom") });
    await useLLMStore.getState().sendMessage("b", "ctx");
    useLLMStore.setState({ config: { ...direct("openai"), mode: "proxy" } });
    await useLLMStore.getState().sendMessage("c", "ctx");

    expect(providers.anthropic).toHaveBeenCalledTimes(1);
    expect(providers.custom).toHaveBeenCalledTimes(1);
    expect(providers.proxy).toHaveBeenCalledTimes(1);
    expect(providers.openai).not.toHaveBeenCalled();
  });

  it("sends the trimmed text, the diagram context and the history to the provider", async () => {
    providers.openai.mockResolvedValue(reply("plain answer"));
    await useLLMStore.getState().sendMessage("  hello  ", "THE-CONTEXT");
    const [, messages, systemPrompt] = providers.openai.mock.calls[0]!;
    expect(messages[messages.length - 1]).toMatchObject({ role: "user", content: "hello" });
    expect(systemPrompt).toContain("THE-CONTEXT");
  });

  it("shows plain text replies and clears the loading state", async () => {
    providers.openai.mockResolvedValue(reply("just text"));
    await useLLMStore.getState().sendMessage("hi", "ctx");
    const state = useLLMStore.getState();
    expect(state.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(last().content).toBe("just text");
    expect(state.isLoading).toBe(false);
    expect(state.streamingContent).toBeNull();
    expect(state.error).toBeNull();
    expect(state.pendingSuggestions).toEqual([]);
  });

  it("streams chunks into the assistant message while the provider is still answering", async () => {
    let seen = "";
    providers.openai.mockImplementation(
      async (_c: unknown, _m: unknown, _s: unknown, onChunk: (c: string) => void) => {
        onChunk("par");
        onChunk("tial");
        seen = useLLMStore.getState().streamingContent ?? "";
        expect(useLLMStore.getState().isLoading).toBe(true);
        return reply("partial");
      },
    );
    await useLLMStore.getState().sendMessage("hi", "ctx");
    expect(seen).toBe("partial");
  });

  it("records an analysis reply as the pending analysis with its summary as the message", async () => {
    providers.openai.mockResolvedValue(
      reply(
        JSON.stringify({
          mode: "analysis",
          summary: "Looks coupled",
          findings: [],
          strengths: ["clear"],
          nextSteps: ["split"],
        }),
      ),
    );
    await useLLMStore.getState().sendMessage("review", "ctx");
    const state = useLLMStore.getState();
    expect(state.pendingAnalysis?.summary).toBe("Looks coupled");
    expect(last().content).toBe("Looks coupled");
    state.dismissPendingAnalysis();
    expect(useLLMStore.getState().pendingAnalysis).toBeNull();
  });

  it("previews proposed nodes and edges on the canvas as one pending suggestion", async () => {
    providers.openai.mockResolvedValue(
      reply(
        envelope("ok", [
          { type: "ADD_NODE", payload: { nodeType: "system", name: "Shop", parentId: null } },
          { type: "ADD_NODE", payload: { nodeType: "system", name: "Pay", parentId: null } },
          {
            type: "ADD_EDGE",
            payload: { sourceId: "@ref:Shop", targetId: "@ref:Pay", label: "charges" },
          },
        ]),
      ),
    );
    await useLLMStore.getState().sendMessage("draw", "ctx");
    const state = useLLMStore.getState();
    expect(state.pendingSuggestions).toHaveLength(1);
    expect(state.pendingSuggestions[0]!.status).toBe("pending");
    expect(state.pendingPreviews[0]!.nodeIds).toHaveLength(2);
    expect(state.pendingPreviews[0]!.edgeIds).toHaveLength(1);
    expect(components().map((c) => c.name)).toEqual(expect.arrayContaining(["Shop", "Pay"]));
    expect(connections()).toHaveLength(1);
    expect(last().content).toMatch(/3|three|alter|change/i);
  });

  it("lays nodes without a position on a grid instead of stacking them", async () => {
    providers.openai.mockResolvedValue(
      reply(
        envelope("ok", [
          { type: "ADD_NODE", payload: { nodeType: "system", name: "A", parentId: null } },
          { type: "ADD_NODE", payload: { nodeType: "system", name: "B", parentId: null } },
        ]),
      ),
    );
    await useLLMStore.getState().sendMessage("draw", "ctx");
    const s = useDiagramStore.getState();
    const layouts = Object.values(s.diagrams[s.activeDiagramId!]!.nodeLayouts);
    expect(layouts).toHaveLength(2);
    expect(layouts[0]!.x).not.toBe(layouts[1]!.x);
  });

  it("creates a child with a parent @ref after its parent, in the second pass", async () => {
    providers.openai.mockResolvedValue(
      reply(
        envelope("ok", [
          {
            type: "ADD_NODE",
            payload: { nodeType: "system", name: "Api", parentId: "@ref:Shop" },
          },
          { type: "ADD_NODE", payload: { nodeType: "panel", name: "Shop", parentId: null } },
        ]),
      ),
    );
    await useLLMStore.getState().sendMessage("draw", "ctx");
    const nodes = components();
    const shop = nodes.find((c) => c.name === "Shop");
    const api = nodes.find((c) => c.name === "Api");
    expect(shop).toBeDefined();
    expect(api).toBeDefined();
    expect(api!.parentId).toBe(shop!.id);
  });

  it("skips an edge whose @ref never resolves", async () => {
    providers.openai.mockResolvedValue(
      reply(
        envelope("ok", [
          { type: "ADD_NODE", payload: { nodeType: "system", name: "A", parentId: null } },
          { type: "ADD_EDGE", payload: { sourceId: "@ref:A", targetId: "@ref:Ghost" } },
        ]),
      ),
    );
    await useLLMStore.getState().sendMessage("draw", "ctx");
    expect(connections()).toHaveLength(0);
    expect(useLLMStore.getState().pendingPreviews[0]!.edgeIds).toEqual([]);
  });

  it("rejecting the suggestion removes the previewed elements again", async () => {
    providers.openai.mockResolvedValue(
      reply(
        envelope("ok", [
          { type: "ADD_NODE", payload: { nodeType: "system", name: "Tmp", parentId: null } },
        ]),
      ),
    );
    await useLLMStore.getState().sendMessage("draw", "ctx");
    const before = components().length;
    const id = useLLMStore.getState().pendingSuggestions[0]!.id;
    useLLMStore.getState().rejectSuggestion(id);
    expect(components().length).toBe(before - 1);
    expect(useLLMStore.getState().pendingSuggestions[0]!.status).toBe("rejected");
    expect(useLLMStore.getState().pendingPreviews).toEqual([]);
  });

  it("accepting the suggestion keeps the elements and marks it accepted", async () => {
    providers.openai.mockResolvedValue(
      reply(
        envelope("ok", [
          { type: "ADD_NODE", payload: { nodeType: "system", name: "Keep", parentId: null } },
        ]),
      ),
    );
    await useLLMStore.getState().sendMessage("draw", "ctx");
    const id = useLLMStore.getState().pendingSuggestions[0]!.id;
    useLLMStore.getState().acceptSuggestion(id);
    expect(components().map((c) => c.name)).toContain("Keep");
    expect(useLLMStore.getState().pendingSuggestions[0]!.status).toBe("accepted");
  });

  it("appends catalog tool results to the reply", async () => {
    providers.openai.mockResolvedValue(
      reply(
        JSON.stringify({
          message: "searching",
          patch: {
            id: "p",
            description: "d",
            actions: [],
            toolCalls: [{ tool: "search_elements", parameters: { query: "database" } }],
          },
        }),
      ),
    );
    await useLLMStore.getState().sendMessage("find", "ctx");
    expect(last().content).toContain("Catalog tool results:");
  });

  it("keeps the user's message and sets the error kind when the provider fails", async () => {
    providers.openai.mockRejectedValue(new LLMProviderError(401, "openai", "bad key"));
    await useLLMStore.getState().sendMessage("hi", "ctx");
    const state = useLLMStore.getState();
    expect(state.error).toBe("auth");
    expect(state.isLoading).toBe(false);
    expect(state.streamingContent).toBeNull();
    expect(state.messages.map((m) => m.role)).toEqual(["user"]);
  });

  it("reports an unexpected exception as an unknown error", async () => {
    providers.openai.mockRejectedValue(new Error("boom"));
    await useLLMStore.getState().sendMessage("hi", "ctx");
    expect(useLLMStore.getState().error).toBe("unknown");
  });

  it("clears the previous error when the next message is sent", async () => {
    providers.openai.mockRejectedValueOnce(new LLMProviderError(429, "openai", "slow"));
    await useLLMStore.getState().sendMessage("one", "ctx");
    expect(useLLMStore.getState().error).toBe("rate_limit");
    providers.openai.mockResolvedValueOnce(reply("ok"));
    await useLLMStore.getState().sendMessage("two", "ctx");
    expect(useLLMStore.getState().error).toBeNull();
  });

  it("feeds earlier assistant JSON back to the model as its plain message", async () => {
    providers.openai.mockResolvedValue(reply("second"));
    useLLMStore.setState({
      messages: [
        { id: "u", role: "user", content: "q", timestamp: 1 },
        { id: "a", role: "assistant", content: JSON.stringify({ message: "said" }), timestamp: 2 },
        {
          id: "b",
          role: "assistant",
          content: JSON.stringify({ mode: "analysis", summary: "sum" }),
          timestamp: 3,
        },
        { id: "c", role: "assistant", content: '{"unknown":1}', timestamp: 4 },
        { id: "d", role: "assistant", content: "{not json}", timestamp: 5 },
      ],
    });
    await useLLMStore.getState().sendMessage("next", "ctx");
    const sent = providers.openai.mock.calls[0]![1] as Array<{ content: string }>;
    expect(sent.map((m) => m.content).slice(0, 5)).toEqual([
      "q",
      "said",
      "sum",
      "[previous diagram suggestion]",
      "[previous diagram suggestion]",
    ]);
  });

  it("stopGeneration is harmless when no agent turn runs", () => {
    expect(() => useLLMStore.getState().stopGeneration()).not.toThrow();
  });
});
