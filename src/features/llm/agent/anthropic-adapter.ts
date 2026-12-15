import { LLMProviderError } from "../errors";
import type { LLMConfig } from "../types";
import { readSse } from "./sse";
import { parseToolArgs } from "./tool-args";
import {
  isAbortError,
  type AgentMessage,
  type AgentPart,
  type ModelAdapter,
  type ModelEvent,
  type ModelStopReason,
  type ModelUsage,
  type ToolResultContent,
  type ToolSpec,
} from "./types";

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";

/** Same ceiling as `providers/anthropic.ts`: conservative, not measured against the live API. */
const MAX_OUTPUT_TOKENS = 16000;

type ImageBlock = { type: "image"; source: { type: "base64"; media_type: string; data: string } };
type AnthropicBlock =
  | { type: "text"; text: string }
  | ImageBlock
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | {
      type: "tool_result";
      tool_use_id: string;
      is_error?: boolean;
      content: Array<{ type: "text"; text: string } | ImageBlock>;
    };

const image = (mediaType: string, data: string): ImageBlock => ({
  type: "image",
  source: { type: "base64", media_type: mediaType, data },
});

function resultBlock(content: ToolResultContent): { type: "text"; text: string } | ImageBlock {
  // The API refuses an empty text block, a tool that printed nothing included.
  return content.type === "text"
    ? { type: "text", text: content.text || "(no output)" }
    : image(content.mediaType, content.data);
}

function toBlock(part: AgentPart): AnthropicBlock | null {
  switch (part.type) {
    case "text":
      return part.text === "" ? null : { type: "text", text: part.text };
    case "image":
      return image(part.mediaType, part.data);
    case "tool-call":
      return { type: "tool_use", id: part.id, name: part.name, input: part.args };
    case "tool-result":
      return {
        type: "tool_result",
        tool_use_id: part.id,
        ...(part.isError ? { is_error: true } : {}),
        content:
          part.content.length > 0
            ? part.content.map(resultBlock)
            : [{ type: "text", text: "(no output)" }],
      };
  }
}

/** The request body for a model turn. Exported for tests. */
export function toAnthropicRequest(
  config: Pick<LLMConfig, "model">,
  input: { system: string; messages: AgentMessage[]; tools: ToolSpec[] },
) {
  const messages = input.messages.flatMap((message) => {
    const content = message.parts.flatMap((part) => toBlock(part) ?? []);
    return content.length > 0 ? [{ role: message.role, content }] : [];
  });
  return {
    model: config.model,
    // The system prompt is the same on every step of a turn: cached, it is read, not re-processed.
    system: [{ type: "text", text: input.system, cache_control: { type: "ephemeral" } }],
    max_tokens: MAX_OUTPUT_TOKENS,
    stream: true,
    messages,
    ...(input.tools.length > 0
      ? {
          tools: input.tools.map((tool) => ({
            name: tool.name,
            description: tool.description,
            input_schema: tool.inputSchema,
          })),
        }
      : {}),
  };
}

function toStopReason(reason: unknown): ModelStopReason {
  if (reason === "end_turn" || reason === "stop_sequence") return "end";
  if (reason === "tool_use") return "tool_use";
  if (reason === "max_tokens") return "length";
  return "other";
}

/** Status the stream's `error` event stands for, so the chat shows the right message. */
function statusOfStreamError(type: unknown): number {
  if (type === "overloaded_error") return 529;
  if (type === "rate_limit_error") return 429;
  if (type === "authentication_error") return 401;
  return 500;
}

interface StreamEvent {
  type?: string;
  index?: number;
  message?: {
    usage?: {
      input_tokens?: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
    };
  };
  content_block?: { type?: string; id?: string; name?: string };
  delta?: { type?: string; text?: string; partial_json?: string; stop_reason?: unknown };
  usage?: { output_tokens?: number };
  error?: { type?: string; message?: string };
}

type OpenBlock = { kind: "text" } | { kind: "tool"; id: string; name: string; json: string };

/**
 * Claude over the Messages API with native tool use (ADR-0018). Called from the browser with the
 * user's key, so it sends the header Anthropic requires for that.
 */
export function createAnthropicAdapter(
  config: LLMConfig,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): ModelAdapter {
  return {
    supports: { tools: true, images: true },
    async *stream({ system, messages, tools, signal }): AsyncGenerator<ModelEvent> {
      let response: Response;
      try {
        response = await fetchImpl(ANTHROPIC_URL, {
          method: "POST",
          signal,
          headers: {
            "Content-Type": "application/json",
            "x-api-key": config.apiKey,
            "anthropic-version": "2023-06-01",
            // Without it the browser's call is refused by CORS.
            "anthropic-dangerous-direct-browser-access": "true",
          },
          body: JSON.stringify(toAnthropicRequest(config, { system, messages, tools })),
        });
      } catch (error) {
        if (isAbortError(error)) throw error;
        throw new LLMProviderError(
          null,
          "anthropic",
          error instanceof Error ? error.message : "Unknown network error",
        );
      }
      if (!response.ok) {
        throw new LLMProviderError(response.status, "anthropic", await response.text());
      }
      if (!response.body) {
        yield { type: "stop", reason: "other" };
        return;
      }

      const open = new Map<number, OpenBlock>();
      const usage: Partial<ModelUsage> = {};
      let reason: ModelStopReason = "other";
      for await (const sse of readSse(response.body)) {
        let event: StreamEvent;
        try {
          event = JSON.parse(sse.data) as StreamEvent;
        } catch {
          continue;
        }
        switch (event.type) {
          case "message_start":
            if (event.message?.usage?.input_tokens !== undefined) {
              // Cached tokens are input too: the count is what the model read, not what it billed.
              const u = event.message.usage;
              usage.inputTokens =
                (u.input_tokens ?? 0) +
                (u.cache_creation_input_tokens ?? 0) +
                (u.cache_read_input_tokens ?? 0);
            }
            break;
          case "content_block_start": {
            const block = event.content_block;
            if (event.index === undefined || !block) break;
            open.set(
              event.index,
              block.type === "tool_use"
                ? { kind: "tool", id: block.id ?? "", name: block.name ?? "", json: "" }
                : { kind: "text" },
            );
            break;
          }
          case "content_block_delta": {
            const block = event.index === undefined ? undefined : open.get(event.index);
            if (event.delta?.type === "text_delta" && event.delta.text) {
              yield { type: "text", delta: event.delta.text };
            } else if (event.delta?.type === "input_json_delta" && block?.kind === "tool") {
              block.json += event.delta.partial_json ?? "";
            }
            break;
          }
          case "content_block_stop": {
            const block = event.index === undefined ? undefined : open.get(event.index);
            if (block?.kind === "tool") {
              const parsed = parseToolArgs(block.json);
              yield {
                type: "tool-call",
                id: block.id,
                name: block.name,
                args: parsed.args,
                ...(parsed.invalid ? { invalid: parsed.invalid } : {}),
              };
            }
            if (event.index !== undefined) open.delete(event.index);
            break;
          }
          case "message_delta":
            if (event.delta?.stop_reason != null) reason = toStopReason(event.delta.stop_reason);
            if (event.usage?.output_tokens !== undefined)
              usage.outputTokens = event.usage.output_tokens;
            break;
          case "error":
            throw new LLMProviderError(
              statusOfStreamError(event.error?.type),
              "anthropic",
              event.error?.message ?? "The stream failed.",
            );
        }
      }
      yield { type: "stop", reason, ...(Object.keys(usage).length > 0 ? { usage } : {}) };
    },
  };
}
