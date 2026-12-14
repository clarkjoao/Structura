import { describe, expect, it } from "vitest";
import {
  curatedCapabilities,
  inferCapabilities,
  limitedReason,
  resolveCapabilities,
} from "./capabilities";
import type { LLMConfig } from "../types";

describe("inferCapabilities", () => {
  const cases: Array<{
    name: string;
    preset: Parameters<typeof inferCapabilities>[0];
    provider: Parameters<typeof inferCapabilities>[1];
    raw: unknown;
    expected: ReturnType<typeof inferCapabilities>;
  }> = [
    {
      name: "OpenRouter: tools and image input reported",
      preset: "openrouter",
      provider: "custom",
      raw: {
        id: "a/b",
        context_length: 128000,
        supported_parameters: ["temperature", "tools"],
        architecture: { input_modalities: ["text", "image"] },
      },
      expected: { tools: true, images: true, contextTokens: 128000 },
    },
    {
      name: "OpenRouter: parameters listed without tools, text only",
      preset: "openrouter",
      provider: "custom",
      raw: {
        id: "a/c",
        supported_parameters: ["temperature"],
        architecture: { input_modalities: ["text"] },
      },
      expected: { tools: false, images: false },
    },
    {
      name: "OpenRouter: nothing reported stays unknown",
      preset: "openrouter",
      provider: "custom",
      raw: { id: "a/d" },
      expected: {},
    },
    {
      name: "Ollama: capabilities with tools and vision",
      preset: "ollama",
      provider: "custom",
      raw: { name: "llama3.2", capabilities: ["completion", "tools", "vision"] },
      expected: { tools: true, images: true },
    },
    {
      name: "Ollama: capabilities without tools",
      preset: "ollama",
      provider: "custom",
      raw: { name: "gemma", capabilities: ["completion"] },
      expected: { tools: false, images: false },
    },
    {
      name: "Ollama: the OpenAI-style list says nothing",
      preset: "ollama",
      provider: "custom",
      raw: { id: "llama3.2", object: "model", owned_by: "library" },
      expected: {},
    },
    {
      name: "LM Studio: tool_use and a vision-language model",
      preset: "lmstudio",
      provider: "custom",
      raw: { id: "qwen-vl", type: "vlm", capabilities: ["tool_use"] },
      expected: { tools: true, images: true },
    },
    {
      name: "a generic gateway reports nothing",
      preset: "openai-compatible",
      provider: "custom",
      raw: { id: "whatever" },
      expected: {},
    },
    {
      name: "an entry that is not an object tells nothing",
      preset: "openrouter",
      provider: "custom",
      raw: "gpt-4o",
      expected: {},
    },
    {
      name: "Anthropic: the Claude 5 family by prefix",
      preset: "anthropic",
      provider: "anthropic",
      raw: { id: "claude-sonnet-5-5" },
      expected: { tools: true, images: true },
    },
    {
      name: "Anthropic: a retired model with no tool use",
      preset: "anthropic",
      provider: "anthropic",
      raw: { id: "claude-2.1" },
      expected: { tools: false, images: false },
    },
    {
      name: "OpenAI: gpt-4o takes tools and images",
      preset: "openai",
      provider: "openai",
      raw: { id: "gpt-4o-mini" },
      expected: { tools: true, images: true },
    },
    {
      name: "OpenAI: o1-mini has neither (matched before o1)",
      preset: "openai",
      provider: "openai",
      raw: { id: "o1-mini" },
      expected: { tools: false, images: false },
    },
    {
      name: "OpenAI: an embedding model is no chat model",
      preset: "openai",
      provider: "openai",
      raw: { id: "text-embedding-3-small" },
      expected: { tools: false, images: false },
    },
    {
      name: "OpenAI: an id the table does not know stays unknown",
      preset: "openai",
      provider: "openai",
      raw: { id: "something-new" },
      expected: {},
    },
  ];

  it.each(cases)("$name", ({ preset, provider, raw, expected }) => {
    expect(inferCapabilities(preset, provider, raw)).toEqual(expected);
  });

  it("matches gpt-4 exactly after the longer prefixes", () => {
    expect(curatedCapabilities("openai", "gpt-4-0613")).toEqual({ tools: true, images: false });
    expect(curatedCapabilities("openai", "gpt-4-turbo-2024")).toEqual({
      tools: true,
      images: true,
    });
  });
});

const custom: LLMConfig = {
  mode: "direct",
  provider: "custom",
  apiKey: "k",
  model: "m",
  baseUrl: "http://localhost:11434/v1",
  preset: "ollama",
};

describe("resolveCapabilities", () => {
  it("is unknown for an endpoint that reported nothing, never true", () => {
    expect(resolveCapabilities(custom)).toEqual({
      tools: undefined,
      images: undefined,
      toolsSource: "unknown",
    });
  });

  it("follows what was recorded for this model, and says whether it was tested", () => {
    const inferred = { ...custom, capabilities: { model: "m", tools: true, images: false } };
    expect(resolveCapabilities(inferred)).toMatchObject({
      tools: true,
      images: false,
      toolsSource: "inferred",
    });
    const tested = { ...custom, capabilities: { model: "m", tools: true, tested: true } };
    expect(resolveCapabilities(tested).toolsSource).toBe("tested");
  });

  it("ignores what was recorded for another model", () => {
    const stale = { ...custom, capabilities: { model: "other", tools: true } };
    expect(resolveCapabilities(stale).tools).toBeUndefined();
  });

  it("lets the user's override win over what was recorded, in both directions", () => {
    const recorded = { model: "m", tools: true, images: true };
    expect(
      resolveCapabilities({ ...custom, capabilities: recorded, toolUse: false }),
    ).toMatchObject({
      tools: false,
      toolsSource: "override",
    });
    expect(
      resolveCapabilities({ ...custom, capabilities: { model: "m", tools: false }, toolUse: true }),
    ).toMatchObject({ tools: true, toolsSource: "override" });
    expect(resolveCapabilities({ ...custom, imageInput: true }).images).toBe(true);
  });

  it("assumes tools and images for the first-party presets, unless the table says no", () => {
    const openai: LLMConfig = { mode: "direct", provider: "openai", apiKey: "k", model: "gpt-4o" };
    expect(resolveCapabilities(openai)).toMatchObject({
      tools: true,
      images: true,
      toolsSource: "first-party",
    });
    expect(resolveCapabilities({ ...openai, model: "brand-new" }).tools).toBe(true);
    expect(resolveCapabilities({ ...openai, model: "o1-mini" }).tools).toBe(false);
    const anthropic: LLMConfig = {
      mode: "direct",
      provider: "anthropic",
      apiKey: "k",
      model: "claude-sonnet-5-5",
    };
    expect(resolveCapabilities(anthropic).tools).toBe(true);
  });

  it("keeps a custom connection that ticked tool use an agent (saved before ADR-0019)", () => {
    const old: LLMConfig = {
      mode: "direct",
      provider: "custom",
      apiKey: "k",
      model: "m",
      baseUrl: "http://x/v1/chat/completions",
      toolUse: true,
    };
    expect(resolveCapabilities(old).tools).toBe(true);
    expect(limitedReason(old)).toBeNull();
  });
});

describe("limitedReason", () => {
  it("names why a connection is on the single-shot path", () => {
    expect(limitedReason({ ...custom, mode: "proxy" })).toBe("proxy");
    expect(limitedReason(custom)).toBe("unknown");
    expect(limitedReason({ ...custom, toolUse: false })).toBe("false");
    expect(limitedReason({ ...custom, toolUse: true })).toBeNull();
    expect(limitedReason({ ...custom, toolUse: true, baseUrl: undefined })).toBe("unknown");
  });
});
