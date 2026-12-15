import { describe, expect, it } from "vitest";
import type { LLMConfig } from "../types";
import { modelAdapterFor } from "./model-adapter";

/** One test per row of the audit table in the change's design.md (section 1). */
const direct = (over: Partial<LLMConfig>): LLMConfig => ({
  mode: "direct",
  provider: "custom",
  apiKey: "k",
  model: "m",
  ...over,
});

describe("modelAdapterFor: who is an agent (ADR-0019 audit)", () => {
  it("row 1: direct + anthropic is an agent", () => {
    const adapter = modelAdapterFor(direct({ provider: "anthropic", model: "claude-sonnet-5-5" }));
    expect(adapter?.supports.tools).toBe(true);
  });

  it("row 2: direct + openai is an agent", () => {
    expect(modelAdapterFor(direct({ provider: "openai", model: "gpt-4o" }))?.supports.tools).toBe(
      true,
    );
  });

  it("row 3: direct + custom, tool use ticked, base URL set is an agent", () => {
    const adapter = modelAdapterFor(
      direct({ baseUrl: "http://x/v1/chat/completions", toolUse: true }),
    );
    expect(adapter?.supports.tools).toBe(true);
  });

  it("row 4: direct + custom otherwise is the envelope", () => {
    expect(modelAdapterFor(direct({ baseUrl: "http://x/v1/chat/completions" }))).toBeNull();
    expect(modelAdapterFor(direct({ toolUse: true }))).toBeNull();
    expect(modelAdapterFor(direct({ baseUrl: "http://x/v1", toolUse: false }))).toBeNull();
  });

  it("row 5: any provider in proxy mode is the envelope", () => {
    for (const provider of ["openai", "anthropic", "custom"] as const) {
      expect(
        modelAdapterFor(direct({ mode: "proxy", provider, baseUrl: "http://x", toolUse: true })),
      ).toBeNull();
    }
  });

  it("a preset whose model was read as tool-capable is an agent; unknown or false is not", () => {
    const openrouter = direct({
      preset: "openrouter",
      baseUrl: "https://openrouter.ai/api/v1",
      model: "a/b",
    });
    expect(modelAdapterFor(openrouter)).toBeNull();
    expect(
      modelAdapterFor({ ...openrouter, capabilities: { model: "a/b", tools: true } })?.supports
        .tools,
    ).toBe(true);
    expect(
      modelAdapterFor({ ...openrouter, capabilities: { model: "a/b", tools: false } }),
    ).toBeNull();
  });

  it("the user's override can take a first-party model off the agent path", () => {
    expect(
      modelAdapterFor(direct({ provider: "openai", model: "gpt-4o", toolUse: false })),
    ).toBeNull();
  });

  it("sends images only when they are known to be read", () => {
    const base = direct({ baseUrl: "http://x/v1/chat/completions", toolUse: true });
    expect(modelAdapterFor(base)?.supports.images).toBe(false);
    expect(modelAdapterFor({ ...base, imageInput: true })?.supports.images).toBe(true);
    expect(
      modelAdapterFor({ ...base, capabilities: { model: "m", images: true } })?.supports.images,
    ).toBe(true);
  });
});
