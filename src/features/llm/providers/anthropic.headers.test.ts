import { afterEach, describe, expect, it, vi } from "vitest";
import { sendMessage } from "./anthropic";
import type { LLMConfig } from "../types";

const config: LLMConfig = {
  mode: "direct",
  provider: "anthropic",
  apiKey: "sk-test",
  model: "claude-sonnet-5-5",
};

afterEach(() => vi.unstubAllGlobals());

describe("the single-shot Anthropic provider", () => {
  it("asks for browser access, or the browser's CORS preflight is refused", async () => {
    const fetchSpy = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response("", { status: 400 }),
    );
    vi.stubGlobal("fetch", fetchSpy);
    await sendMessage(config, [], "system", () => undefined).catch(() => undefined);
    const init = fetchSpy.mock.calls[0]?.[1];
    expect(
      (init?.headers as Record<string, string>)["anthropic-dangerous-direct-browser-access"],
    ).toBe("true");
  });
});
