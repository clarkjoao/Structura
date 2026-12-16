import { describe, expect, it } from "vitest";
import { chatCompletionsUrl } from "./endpoints";

const custom = (baseUrl: string, preset?: "openrouter") => ({
  provider: "custom" as const,
  apiKey: "k",
  baseUrl,
  ...(preset && { preset }),
});

describe("the chat endpoint of a connection", () => {
  it("adds the path to a preset's API root", () => {
    expect(chatCompletionsUrl(custom("https://openrouter.ai/api/v1", "openrouter"))).toBe(
      "https://openrouter.ai/api/v1/chat/completions",
    );
  });

  it("adds the path to the API root of a connection with no preset (the 404 on /v1)", () => {
    expect(chatCompletionsUrl(custom("https://api.example.com/v1"))).toBe(
      "https://api.example.com/v1/chat/completions",
    );
    expect(chatCompletionsUrl(custom("https://api.example.com/v1/"))).toBe(
      "https://api.example.com/v1/chat/completions",
    );
  });

  it("keeps the full endpoint a connection saved before presets holds", () => {
    expect(chatCompletionsUrl(custom("https://x.test/v1/chat/completions"))).toBe(
      "https://x.test/v1/chat/completions",
    );
    expect(chatCompletionsUrl(custom("https://x.test/api/llm"))).toBe("https://x.test/api/llm");
  });
});
