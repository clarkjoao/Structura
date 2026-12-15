import { resolveCapabilities } from "../connections/capabilities";
import type { LLMConfig } from "../types";
import { createAnthropicAdapter } from "./anthropic-adapter";
import { createCustomAdapter, createOpenAIAdapter } from "./openai-adapter";
import { createOpenAIResponsesAdapter } from "./openai-responses-adapter";
import type { ModelAdapter } from "./types";

/**
 * The adapter for a connection, or null when it has no tool use (ADR-0018, ADR-0019): the chat
 * then takes the single-shot path it always had. Capabilities are tri-state; unknown is not
 * assumed true.
 *
 * - The team proxy: never. Its contract (`provider`, `model`, `messages`, `systemPrompt`) has no
 *   tools and no images.
 * - Anthropic and OpenAI, direct: native tool use and images, unless the user (or the curated
 *   table for that model) says the model has none.
 * - A compatible endpoint (OpenRouter, Ollama, LM Studio, a gateway, an older "custom"): only when
 *   tool use is known true, from the user's override, the endpoint's own report or a passed test —
 *   a model that ignores `tools` would answer in prose.
 */
/**
 * Whether the OpenAI preset talks to the Responses API instead of chat.completions (ADR-0019).
 * Off until a live check with a real key: the adapter is tested against documented event shapes
 * only, and a stateless reasoning-model call may need its reasoning items sent back.
 */
export const OPENAI_RESPONSES_ENABLED = false;

export function modelAdapterFor(
  config: LLMConfig,
  fetchImpl?: typeof fetch,
  options: { openaiResponses?: boolean } = {},
): ModelAdapter | null {
  if (config.mode === "proxy") return null;
  const { tools } = resolveCapabilities(config);
  if (config.provider === "anthropic") {
    return tools === false ? null : createAnthropicAdapter(config, fetchImpl);
  }
  if (config.provider === "openai") {
    if (tools === false) return null;
    return (options.openaiResponses ?? OPENAI_RESPONSES_ENABLED)
      ? createOpenAIResponsesAdapter(config, fetchImpl)
      : createOpenAIAdapter(config, fetchImpl);
  }
  if (config.provider === "custom" && tools === true && config.baseUrl) {
    return createCustomAdapter(config, fetchImpl);
  }
  return null;
}
