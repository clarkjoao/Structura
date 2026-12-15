import { beforeEach, describe, expect, it, vi } from "vitest";
import { MODEL_LIST_TTL_MS, listModels, modelCacheKey, parseModelList } from "./models";

const json = (body: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(body), { status: 200, ...init });

const openrouter = {
  provider: "custom",
  preset: "openrouter",
  baseUrl: "https://openrouter.ai/api/v1",
  apiKey: "sk-or-SECRET123",
} as const;

// Shapes recorded from each service's list endpoint (trimmed to the fields read).
const OPENROUTER_LIST = {
  data: [
    {
      id: "anthropic/claude-sonnet-5-5",
      name: "Anthropic: Claude Sonnet 5.5",
      context_length: 200000,
      architecture: { input_modalities: ["text", "image"] },
      supported_parameters: ["tools", "temperature"],
    },
    {
      id: "meta/tiny",
      name: "Meta: Tiny",
      architecture: { input_modalities: ["text"] },
      supported_parameters: ["temperature"],
    },
  ],
};
const OLLAMA_COMPAT_LIST = {
  object: "list",
  data: [{ id: "llama3.2:latest", object: "model", owned_by: "library" }],
};
const OLLAMA_NATIVE_LIST = {
  models: [{ name: "qwen2.5:7b", capabilities: ["completion", "tools"] }],
};
const OPENAI_LIST = { object: "list", data: [{ id: "gpt-4o" }, { id: "text-embedding-3-small" }] };
const ANTHROPIC_LIST = {
  data: [{ type: "model", id: "claude-sonnet-5-5", display_name: "Claude Sonnet 5.5" }],
  has_more: false,
};

beforeEach(() => localStorage.clear());

describe("parseModelList: one test per recorded shape", () => {
  it("OpenRouter: names, capabilities and context", () => {
    const models = parseModelList(OPENROUTER_LIST, "openrouter", { provider: "custom" });
    expect(models).toEqual([
      {
        id: "anthropic/claude-sonnet-5-5",
        label: "Anthropic: Claude Sonnet 5.5",
        capabilities: { tools: true, images: true, contextTokens: 200000 },
      },
      {
        id: "meta/tiny",
        label: "Meta: Tiny",
        capabilities: { tools: false, images: false },
      },
    ]);
  });

  it("Ollama's OpenAI-compatible list: ids only, capabilities unknown", () => {
    expect(parseModelList(OLLAMA_COMPAT_LIST, "ollama", { provider: "custom" })).toEqual([
      { id: "llama3.2:latest", capabilities: {} },
    ]);
  });

  it("Ollama's native list: names, with the capabilities it reports", () => {
    expect(parseModelList(OLLAMA_NATIVE_LIST, "ollama", { provider: "custom" })).toEqual([
      { id: "qwen2.5:7b", capabilities: { tools: true, images: false } },
    ]);
  });

  it("OpenAI: the curated table fills the capabilities the list lacks", () => {
    const models = parseModelList(OPENAI_LIST, "openai", { provider: "openai" });
    expect(models.map((m) => [m.id, m.capabilities.tools])).toEqual([
      ["gpt-4o", true],
      ["text-embedding-3-small", false],
    ]);
  });

  it("Anthropic: display names", () => {
    expect(parseModelList(ANTHROPIC_LIST, "anthropic", { provider: "anthropic" })).toEqual([
      {
        id: "claude-sonnet-5-5",
        label: "Claude Sonnet 5.5",
        capabilities: { tools: true, images: true },
      },
    ]);
  });

  it("a generic gateway: ids, unknown capabilities, duplicates dropped", () => {
    const body = { data: [{ id: "b" }, { id: "a" }, { id: "a" }, { nope: 1 }, "x"] };
    expect(parseModelList(body, "openai-compatible", { provider: "custom" })).toEqual([
      { id: "a", capabilities: {} },
      { id: "b", capabilities: {} },
    ]);
  });

  it("anything else is an empty list", () => {
    expect(parseModelList(null, undefined, { provider: "custom" })).toEqual([]);
    expect(parseModelList({ data: "no" }, undefined, { provider: "custom" })).toEqual([]);
  });
});

describe("listModels", () => {
  it("fetches from the preset's models URL with the key, and caches by endpoint (not by key)", async () => {
    const fetchImpl = vi.fn(async () => json(OPENROUTER_LIST));
    const first = await listModels(openrouter, { fetchImpl });
    expect(first).toMatchObject({ ok: true, fromCache: false });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/models");
    expect(init.headers).toMatchObject({ Authorization: "Bearer sk-or-SECRET123" });

    const second = await listModels(openrouter, { fetchImpl });
    expect(second).toMatchObject({ ok: true, fromCache: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const stored = localStorage.getItem(modelCacheKey(openrouter));
    expect(stored).toBeTruthy();
    expect(stored).not.toContain("SECRET123");
    expect(modelCacheKey(openrouter)).not.toContain("SECRET123");
  });

  it("asks again once the TTL has passed, or when forced", async () => {
    const fetchImpl = vi.fn(async () => json(OPENROUTER_LIST));
    let now = 1_000;
    await listModels(openrouter, { fetchImpl, now: () => now });
    now += MODEL_LIST_TTL_MS + 1;
    await listModels(openrouter, { fetchImpl, now: () => now });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    await listModels(openrouter, { fetchImpl, now: () => now, force: true });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("types each failure instead of throwing", async () => {
    const run = (fetchImpl: typeof fetch) => listModels(openrouter, { fetchImpl, force: true });
    expect(await run(async () => new Response("no", { status: 401 }))).toMatchObject({
      ok: false,
      error: { kind: "auth", status: 401 },
    });
    expect(await run(async () => new Response("gone", { status: 404 }))).toMatchObject({
      ok: false,
      error: { kind: "http", status: 404 },
    });
    expect(
      await run(async () => {
        throw new TypeError("Failed to fetch");
      }),
    ).toMatchObject({ ok: false, error: { kind: "cors" } });
    expect(await run(async () => new Response("<html>", { status: 200 }))).toMatchObject({
      ok: false,
      error: { kind: "http" },
    });
  });

  it("has no URL to ask for a generic endpoint with no base", async () => {
    const fetchImpl = vi.fn();
    const result = await listModels(
      { provider: "custom", preset: "openai-compatible", apiKey: "" },
      { fetchImpl },
    );
    expect(result.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("does not cache an empty list", async () => {
    const fetchImpl = vi.fn(async () => json({ data: [] }));
    await listModels(openrouter, { fetchImpl });
    await listModels(openrouter, { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
