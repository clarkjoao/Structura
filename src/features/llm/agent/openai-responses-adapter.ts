import { LLMProviderError } from "../errors";
import type { LLMConfig } from "../types";
import { readSse } from "./sse";
import { parseToolArgs } from "./tool-args";
import {
  isAbortError,
  type AgentMessage,
  type ModelAdapter,
  type ModelEvent,
  type ModelStopReason,
  type ModelUsage,
  type ToolResultContent,
  type ToolSpec,
} from "./types";

/**
 * The OpenAI Responses API (ADR-0019) behind the same `ModelAdapter` as the others.
 *
 * NOT ON BY DEFAULT: see `OPENAI_RESPONSES_ENABLED` in `model-adapter.ts`. It is written from the
 * documented event shapes and tested against recorded-shape fixtures, not against the live API
 * (no key was available), and a stateless call with a reasoning model may need its reasoning items
 * sent back, which this adapter does not do. Turn it on only after a live check.
 */

const RESPONSES_URL = "https://api.openai.com/v1/responses";
const MAX_OUTPUT_TOKENS = 16000;

type InputItem = Record<string, unknown>;

const dataUrl = (mediaType: string, data: string) => `data:${mediaType};base64,${data}`;

function outputText(content: ToolResultContent[], images: boolean): string {
  const lines = content.map((c) =>
    c.type === "text" ? c.text : images ? "(image: see the next message)" : "(image not sent)",
  );
  return lines.join("\n") || "(no output)";
}

/** The `input` items of a turn. Exported for tests. */
export function toResponsesInput(messages: AgentMessage[], images: boolean): InputItem[] {
  const items: InputItem[] = [];
  for (const message of messages) {
    if (message.role === "assistant") {
      for (const part of message.parts) {
        if (part.type === "text" && part.text) {
          items.push({
            role: "assistant",
            content: [{ type: "output_text", text: part.text }],
          });
        } else if (part.type === "tool-call") {
          items.push({
            type: "function_call",
            call_id: part.id,
            name: part.name,
            arguments: JSON.stringify(part.args),
          });
        }
      }
      continue;
    }
    // A tool's output is a string; an image it returned follows as a user message.
    const content: Array<Record<string, unknown>> = [];
    for (const part of message.parts) {
      if (part.type === "tool-result") {
        items.push({
          type: "function_call_output",
          call_id: part.id,
          output: outputText(part.content, images),
        });
        if (images) {
          for (const c of part.content) {
            if (c.type === "image") {
              content.push({ type: "input_text", text: `Image returned by ${part.name}:` });
              content.push({ type: "input_image", image_url: dataUrl(c.mediaType, c.data) });
            }
          }
        }
      } else if (part.type === "text") {
        if (part.text) content.push({ type: "input_text", text: part.text });
      } else if (part.type === "image" && images) {
        content.push({ type: "input_image", image_url: dataUrl(part.mediaType, part.data) });
      }
    }
    if (content.length > 0) items.push({ role: "user", content });
  }
  return items;
}

export function toResponsesTools(tools: ToolSpec[]) {
  return tools.map((tool) => ({
    type: "function",
    name: tool.name,
    description: tool.description,
    parameters: tool.inputSchema,
  }));
}

interface StreamEvent {
  type?: string;
  delta?: string;
  output_index?: number;
  item?: { type?: string; call_id?: string; name?: string; arguments?: string };
  response?: {
    status?: string;
    usage?: { input_tokens?: number; output_tokens?: number };
    incomplete_details?: { reason?: string } | null;
    error?: { message?: string } | null;
  };
  message?: string;
}

export function createOpenAIResponsesAdapter(
  config: LLMConfig,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): ModelAdapter {
  return {
    supports: { tools: true, images: true },
    async *stream({ system, messages, tools, signal }): AsyncGenerator<ModelEvent> {
      let response: Response;
      try {
        response = await fetchImpl(RESPONSES_URL, {
          method: "POST",
          signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.apiKey}`,
          },
          body: JSON.stringify({
            model: config.model,
            instructions: system,
            input: toResponsesInput(messages, true),
            ...(tools.length > 0 ? { tools: toResponsesTools(tools) } : {}),
            stream: true,
            // The thread lives in Structura, not on the server.
            store: false,
            max_output_tokens: MAX_OUTPUT_TOKENS,
          }),
        });
      } catch (error) {
        if (isAbortError(error)) throw error;
        throw new LLMProviderError(
          null,
          "openai",
          error instanceof Error ? error.message : "Unknown network error",
        );
      }
      if (!response.ok)
        throw new LLMProviderError(response.status, "openai", await response.text());
      if (!response.body) {
        yield { type: "stop", reason: "other" };
        return;
      }

      // A call is complete at `output_item.done`, which carries its whole arguments.
      const calls = new Map<number, { id: string; name: string; json: string }>();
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
          case "response.output_text.delta":
            if (event.delta) yield { type: "text", delta: event.delta };
            break;
          case "response.output_item.done":
            if (event.item?.type === "function_call") {
              calls.set(event.output_index ?? calls.size, {
                id: event.item.call_id ?? "",
                name: event.item.name ?? "",
                json: event.item.arguments ?? "",
              });
            }
            break;
          case "response.completed":
          case "response.incomplete": {
            const done = event.response;
            if (done?.usage?.input_tokens !== undefined)
              usage.inputTokens = done.usage.input_tokens;
            if (done?.usage?.output_tokens !== undefined)
              usage.outputTokens = done.usage.output_tokens;
            reason =
              event.type === "response.incomplete"
                ? done?.incomplete_details?.reason === "max_output_tokens"
                  ? "length"
                  : "other"
                : "end";
            break;
          }
          case "response.failed":
            throw new LLMProviderError(
              500,
              "openai",
              event.response?.error?.message ?? "The response failed.",
            );
          case "error":
            throw new LLMProviderError(500, "openai", event.message ?? "The stream failed.");
          default:
            break;
        }
      }
      for (const [, call] of [...calls].sort(([a], [b]) => a - b)) {
        const parsed = parseToolArgs(call.json);
        yield {
          type: "tool-call",
          id: call.id || `call_${crypto.randomUUID()}`,
          name: call.name,
          args: parsed.args,
          ...(parsed.invalid ? { invalid: parsed.invalid } : {}),
        };
      }
      if (calls.size > 0 && reason === "end") reason = "tool_use";
      yield { type: "stop", reason, ...(Object.keys(usage).length > 0 ? { usage } : {}) };
    },
  };
}
