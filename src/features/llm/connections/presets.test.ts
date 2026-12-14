import { describe, expect, it } from "vitest";
import { chatCompletionsUrl, modelsUrl, requestHeaders } from "./endpoints";
import {
  CONNECTION_PRESETS,
  connectionFieldsFor,
  getPreset,
  isPresetId,
  protocolOf,
} from "./presets";

describe("connection presets are data (ADR-0019)", () => {
  it("has the six presets and no more", () => {
    expect(CONNECTION_PRESETS.map((p) => p.id)).toEqual([
      "openrouter",
      "openai",
      "anthropic",
      "ollama",
      "lmstudio",
      "openai-compatible",
    ]);
  });

  it("carries the documented base URLs", () => {
    expect(getPreset("openrouter")?.baseUrl).toBe("https://openrouter.ai/api/v1");
    expect(getPreset("ollama")?.baseUrl).toBe("http://localhost:11434/v1");
    expect(getPreset("lmstudio")?.baseUrl).toBe("http://localhost:1234/v1");
    expect(getPreset("openai-compatible")?.baseUrl).toBeUndefined();
  });

  it("marks the local ones as needing no key, and every one has a CORS hint", () => {
    expect(CONNECTION_PRESETS.filter((p) => p.local).map((p) => p.id)).toEqual([
      "ollama",
      "lmstudio",
    ]);
    for (const preset of CONNECTION_PRESETS) expect(preset.corsHint).toBeTruthy();
  });

  it("recognises a preset id, and nothing else", () => {
    expect(isPresetId("ollama")).toBe(true);
    expect(isPresetId("gemini")).toBe(false);
    expect(isPresetId(undefined)).toBe(false);
  });

  it("derives the protocol from the provider for a connection with no preset", () => {
    expect(protocolOf({ provider: "anthropic" })).toBe("anthropic");
    expect(protocolOf({ provider: "openai" })).toBe("openai-chat");
    expect(protocolOf({ provider: "custom" })).toBe("openai-chat");
    expect(protocolOf({ provider: "custom", preset: "anthropic" })).toBe("anthropic");
  });

  it("fills only the fields a connection already has", () => {
    expect(connectionFieldsFor(getPreset("openrouter")!)).toEqual({
      mode: "direct",
      provider: "custom",
      preset: "openrouter",
      baseUrl: "https://openrouter.ai/api/v1",
    });
    // The first-party presets have an endpoint of their own: no URL is stored.
    expect(connectionFieldsFor(getPreset("openai")!)).toEqual({
      mode: "direct",
      provider: "openai",
      preset: "openai",
    });
  });
});

describe("endpoints", () => {
  const base = { apiKey: "k", provider: "custom" } as const;

  it("adds the chat path to a preset's API root, and keeps a full endpoint as it is", () => {
    expect(
      chatCompletionsUrl({ ...base, preset: "ollama", baseUrl: "http://localhost:11434/v1/" }),
    ).toBe("http://localhost:11434/v1/chat/completions");
    expect(
      chatCompletionsUrl({
        ...base,
        preset: "openai-compatible",
        baseUrl: "http://x/v1/chat/completions",
      }),
    ).toBe("http://x/v1/chat/completions");
    // Saved before presets: the base URL was the whole endpoint, whatever it ended with.
    expect(chatCompletionsUrl({ ...base, baseUrl: "http://x/custom/endpoint" })).toBe(
      "http://x/custom/endpoint",
    );
  });

  it("derives the models URL from either shape", () => {
    expect(
      modelsUrl({ ...base, preset: "openrouter", baseUrl: "https://openrouter.ai/api/v1" }),
    ).toBe("https://openrouter.ai/api/v1/models");
    expect(modelsUrl({ ...base, baseUrl: "http://x/v1/chat/completions" })).toBe(
      "http://x/v1/models",
    );
    expect(modelsUrl({ ...base })).toBeNull();
    expect(modelsUrl({ ...base, provider: "anthropic" })).toBe(
      "https://api.anthropic.com/v1/models",
    );
  });

  it("sends no auth header for a local server with no key", () => {
    expect(
      requestHeaders({ ...base, apiKey: "", preset: "ollama", baseUrl: "http://x/v1" }),
    ).toEqual({});
    expect(requestHeaders({ ...base, apiKey: "k" })).toEqual({ Authorization: "Bearer k" });
    expect(requestHeaders({ ...base, apiKey: "k", authHeader: "x-api-key" })).toEqual({
      "x-api-key": "k",
    });
  });
});
