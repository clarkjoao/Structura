import type { LLMConfig } from "../types";
import { createAnthropicAdapter } from "./anthropic-adapter";
import { createCustomAdapter, createOpenAIAdapter } from "./openai-adapter";
import type { ModelAdapter } from "./types";

/**
 * The adapter for a connection, or null when its provider has no tool use (ADR-0018): the chat
 * then takes the single-shot path it always had.
 *
 * - Anthropic and OpenAI, direct: native tool use, and images.
 * - A custom OpenAI-compatible endpoint: only when the connection says its model takes tool
 *   calls — a server cannot be asked, and a model that ignores `tools` would answer in prose.
 * - The team proxy: never. Its contract (`provider`, `model`, `messages`, `systemPrompt`) has no
 *   tools and no images.
 */
export function modelAdapterFor(config: LLMConfig, fetchImpl?: typeof fetch): ModelAdapter | null {
  if (config.mode === "proxy") return null;
  if (config.provider === "anthropic") return createAnthropicAdapter(config, fetchImpl);
  if (config.provider === "openai") return createOpenAIAdapter(config, fetchImpl);
  if (config.provider === "custom" && config.toolUse === true && config.baseUrl) {
    return createCustomAdapter(config, fetchImpl);
  }
  return null;
}
