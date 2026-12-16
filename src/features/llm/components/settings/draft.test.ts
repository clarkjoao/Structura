import { describe, expect, it } from "vitest";
import type { LLMConnection } from "../../types";
import {
  applyChoice,
  canSave,
  choiceFor,
  connectionFromDraft,
  defaultConnectionName,
  draftFromConnection,
  emptyDraft,
  endpointOf,
  validateDraft,
} from "./draft";

const legacyCustom: LLMConnection = {
  id: "old",
  name: "Mine",
  mode: "direct",
  provider: "custom",
  apiKey: "k",
  model: "m",
  baseUrl: "http://x/v1/chat/completions",
  authHeader: "x-api-key",
  extraHeaders: { "X-Org": "acme" },
  extraParams: { temperature: 0.2 },
  toolUse: true,
};

describe("the connection form's draft", () => {
  it("a preset fills the protocol, base URL and nothing else the user must enter", () => {
    const draft = applyChoice(emptyDraft("openai-compatible"), "openrouter");
    expect(draft).toMatchObject({
      choice: "openrouter",
      mode: "direct",
      provider: "custom",
      preset: "openrouter",
      baseUrl: "https://openrouter.ai/api/v1",
    });
    expect(canSave(draft)).toBe(false);
    expect(canSave({ ...draft, model: "a/b" })).toBe(true);
  });

  it("OpenRouter in three steps: pick, paste a key, pick a model — saved with no URL, header or capability typed", () => {
    const draft = { ...emptyDraft("openrouter"), apiKey: "sk-or", model: "a/b" };
    expect(validateDraft(draft)).toEqual({});
    expect(connectionFromDraft(draft, "Connection")).toMatchObject({
      name: "Connection",
      mode: "direct",
      provider: "custom",
      preset: "openrouter",
      apiKey: "sk-or",
      model: "a/b",
      baseUrl: "https://openrouter.ai/api/v1",
      toolUse: undefined,
      imageInput: undefined,
    });
  });

  it("a first-party preset stores no base URL", () => {
    const saved = connectionFromDraft(
      { ...emptyDraft("anthropic"), model: "claude-sonnet-5-5" },
      "n",
    );
    expect(saved).toMatchObject({ provider: "anthropic", preset: "anthropic", baseUrl: undefined });
  });

  it("a local preset saves with no key", () => {
    expect(canSave({ ...emptyDraft("ollama"), model: "llama3.2" })).toBe(true);
  });

  it("a generic endpoint needs a valid base URL", () => {
    const draft = { ...emptyDraft("openai-compatible"), model: "m" };
    expect(validateDraft(draft).baseUrl).toBe("required");
    expect(canSave(draft)).toBe(false);
    expect(validateDraft({ ...draft, baseUrl: "ftp://x" }).baseUrl).toBe("invalid");
    expect(validateDraft({ ...draft, baseUrl: "http://x/v1" }).baseUrl).toBeUndefined();
  });

  it("the proxy is a mode: no model or key is needed", () => {
    const draft = emptyDraft("proxy");
    expect(draft).toMatchObject({ mode: "proxy", preset: undefined });
    expect(canSave(draft)).toBe(true);
    expect(connectionFromDraft(draft, "Team")).toMatchObject({
      mode: "proxy",
      model: "gpt-4o-mini",
    });
  });

  it("reports invalid JSON in the advanced fields", () => {
    const draft = {
      ...emptyDraft("openrouter"),
      extraHeadersText: "{",
      extraBodyParamsText: "[1]",
    };
    expect(validateDraft(draft)).toEqual({ extraHeaders: "invalid", extraBodyParams: "invalid" });
  });

  it("an old connection opens with its fields intact and saves back the same", () => {
    const draft = draftFromConnection(legacyCustom);
    expect(draft).toMatchObject({
      id: "old",
      choice: "openai-compatible",
      preset: undefined,
      baseUrl: "http://x/v1/chat/completions",
      authHeader: "x-api-key",
      toolUse: "yes",
    });
    expect(connectionFromDraft(draft, "n")).toEqual({
      ...legacyCustom,
      preset: undefined,
      capabilities: undefined,
      imageInput: undefined,
    });
  });

  it("reads each kind of old connection as the preset that matches it", () => {
    const base = { id: "i", name: "n", apiKey: "", model: "m" } as const;
    expect(choiceFor({ ...base, mode: "proxy", provider: "openai" })).toBe("proxy");
    expect(choiceFor({ ...base, mode: "direct", provider: "openai" })).toBe("openai");
    expect(choiceFor({ ...base, mode: "direct", provider: "anthropic" })).toBe("anthropic");
    expect(choiceFor({ ...base, mode: "direct", provider: "custom", preset: "ollama" })).toBe(
      "ollama",
    );
  });

  it("drops what was read for another model, and keeps it for the same one", () => {
    const draft = {
      ...emptyDraft("openrouter"),
      model: "a/b",
      capabilities: { model: "a/b", tools: true },
    };
    expect(connectionFromDraft(draft, "n").capabilities).toEqual({ model: "a/b", tools: true });
    expect(connectionFromDraft({ ...draft, model: "c/d" }, "n").capabilities).toBeUndefined();
  });

  it("carries the overrides, and 'auto' clears them", () => {
    const draft = {
      ...emptyDraft("openrouter"),
      model: "m",
      toolUse: "no",
      imageInput: "yes",
    } as const;
    expect(connectionFromDraft(draft, "n")).toMatchObject({ toolUse: false, imageInput: true });
    expect(connectionFromDraft({ ...draft, toolUse: "auto" }, "n").toolUse).toBeUndefined();
  });

  it("gives the model list and the test what they need, and not the unused fields", () => {
    expect(endpointOf({ ...emptyDraft("ollama"), apiKey: "" })).toEqual({
      provider: "custom",
      preset: "ollama",
      apiKey: "",
      baseUrl: "http://localhost:11434/v1",
    });
    expect(endpointOf({ ...emptyDraft("openai"), apiKey: "k" })).toEqual({
      provider: "openai",
      preset: "openai",
      apiKey: "k",
    });
  });
});

describe("the name a connection gets by default", () => {
  const text = (key: string) => key.split(".").slice(-2, -1)[0] ?? key;

  it("is the provider, then the model once there is one", () => {
    const draft = emptyDraft("anthropic");
    expect(defaultConnectionName(draft, text)).toBe("anthropic");
    expect(defaultConnectionName({ ...draft, model: " claude-x " }, text)).toBe(
      "anthropic · claude-x",
    );
  });

  it("names the team proxy", () => {
    expect(defaultConnectionName(emptyDraft("proxy"), text)).toBe("proxy");
  });
});
