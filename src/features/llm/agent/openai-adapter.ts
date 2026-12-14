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

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";

/** Same ceiling as `providers/openai.ts`, measured there against the live API. */
const OPENAI_MAX_OUTPUT_TOKENS = 16000;

interface OpenAIAdapterOptions {
  url: string;
  headers: Record<string, string>;
  errorOrigin: "openai" | "custom";
  /** Whether images may be sent; when not, a tool's image becomes a line saying it was not. */
  images: boolean;
  /** Ask for token usage in the stream; some compatible servers refuse the option. */
  includeUsage: boolean;
  maxTokens?: number;
  extraParams?: Record<string, unknown>;
}

type ContentPart =
  { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

const dataUrl = (mediaType: string, data: string) => `data:${mediaType};base64,${data}`;

function textOf(content: ToolResultContent[], images: boolean): string {
  const lines = content.map((c) =>
    c.type === "text" ? c.text : images ? "(image: see the next message)" : "(image not sent)",
  );
  return lines.join("\n") || "(no output)";
}

/** The messages of a model turn in the Chat Completions shape. Exported for tests. */
export function toOpenAIMessages(system: string, messages: AgentMessage[], images: boolean) {
  const out: Array<Record<string, unknown>> = [{ role: "system", content: system }];
  for (const message of messages) {
    if (message.role === "assistant") {
      const text = message.parts.flatMap((p) => (p.type === "text" && p.text ? [p.text] : []));
      const calls = message.parts.flatMap((p) =>
        p.type === "tool-call"
          ? [
              {
                id: p.id,
                type: "function",
                function: { name: p.name, arguments: JSON.stringify(p.args) },
              },
            ]
          : [],
      );
      if (text.length === 0 && calls.length === 0) continue;
      out.push({
        role: "assistant",
        content: text.length > 0 ? text.join("\n") : null,
        ...(calls.length > 0 ? { tool_calls: calls } : {}),
      });
      continue;
    }
    // Tool results are messages of their own, straight after the call; an image in one cannot ride
    // in a tool message, so it follows as a user message.
    const followUp: ContentPart[] = [];
    const rest: ContentPart[] = [];
    for (const part of message.parts) {
      if (part.type === "tool-result") {
        out.push({ role: "tool", tool_call_id: part.id, content: textOf(part.content, images) });
        if (images) {
          for (const c of part.content) {
            if (c.type === "image") {
              followUp.push({ type: "text", text: `Image returned by ${part.name}:` });
              followUp.push({
                type: "image_url",
                image_url: { url: dataUrl(c.mediaType, c.data) },
              });
            }
          }
        }
      } else if (part.type === "text") {
        if (part.text) rest.push({ type: "text", text: part.text });
      } else if (part.type === "image") {
        if (images)
          rest.push({ type: "image_url", image_url: { url: dataUrl(part.mediaType, part.data) } });
      }
    }
    const content = [...followUp, ...rest];
    if (content.length === 0) continue;
    // Plain text stays a string: servers that predate content arrays read it.
    const onlyText = content.every((c) => c.type === "text");
    out.push({
      role: "user",
      content: onlyText
        ? content.map((c) => (c.type === "text" ? c.text : "")).join("\n")
        : content,
    });
  }
  return out;
}

export function toOpenAITools(tools: ToolSpec[]) {
  return tools.map((tool) => ({
    type: "function",
    function: { name: tool.name, description: tool.description, parameters: tool.inputSchema },
  }));
}

function toStopReason(reason: unknown): ModelStopReason {
  if (reason === "stop") return "end";
  if (reason === "tool_calls" || reason === "function_call") return "tool_use";
  if (reason === "length") return "length";
  return "other";
}

interface Chunk {
  choices?: Array<{
    delta?: {
      content?: unknown;
      tool_calls?: Array<{
        index?: number;
        id?: string;
        function?: { name?: string; arguments?: string };
      }>;
    };
    finish_reason?: unknown;
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string; code?: unknown };
}

export function createOpenAICompatibleAdapter(
  options: OpenAIAdapterOptions,
  model: string,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): ModelAdapter {
  return {
    supports: { tools: true, images: options.images },
    async *stream({ system, messages, tools, signal }): AsyncGenerator<ModelEvent> {
      let response: Response;
      try {
        response = await fetchImpl(options.url, {
          method: "POST",
          signal,
          headers: { "Content-Type": "application/json", ...options.headers },
          body: JSON.stringify({
            model,
            stream: true,
            ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
            ...(options.includeUsage ? { stream_options: { include_usage: true } } : {}),
            messages: toOpenAIMessages(system, messages, options.images),
            ...(tools.length > 0 ? { tools: toOpenAITools(tools) } : {}),
            ...(options.extraParams ?? {}),
          }),
        });
      } catch (error) {
        if (isAbortError(error)) throw error;
        throw new LLMProviderError(
          null,
          options.errorOrigin,
          error instanceof Error ? error.message : "Unknown network error",
        );
      }
      if (!response.ok) {
        throw new LLMProviderError(response.status, options.errorOrigin, await response.text());
      }
      if (!response.body) {
        yield { type: "stop", reason: "other" };
        return;
      }

      // Arguments arrive in pieces, by `index`, so a call is complete only at the end.
      const calls = new Map<number, { id: string; name: string; json: string }>();
      const usage: Partial<ModelUsage> = {};
      let reason: ModelStopReason = "other";
      for await (const sse of readSse(response.body)) {
        if (sse.data === "[DONE]") continue;
        let chunk: Chunk;
        try {
          chunk = JSON.parse(sse.data) as Chunk;
        } catch {
          continue;
        }
        if (chunk.error) {
          throw new LLMProviderError(
            500,
            options.errorOrigin,
            chunk.error.message ?? "The stream failed.",
          );
        }
        if (chunk.usage) {
          if (chunk.usage.prompt_tokens !== undefined)
            usage.inputTokens = chunk.usage.prompt_tokens;
          if (chunk.usage.completion_tokens !== undefined)
            usage.outputTokens = chunk.usage.completion_tokens;
        }
        const choice = chunk.choices?.[0];
        if (!choice) continue;
        const text = choice.delta?.content;
        if (typeof text === "string" && text) yield { type: "text", delta: text };
        for (const call of choice.delta?.tool_calls ?? []) {
          const index = call.index ?? 0;
          const known = calls.get(index) ?? { id: "", name: "", json: "" };
          if (call.id) known.id = call.id;
          if (call.function?.name) known.name = call.function.name;
          known.json += call.function?.arguments ?? "";
          calls.set(index, known);
        }
        if (choice.finish_reason != null) reason = toStopReason(choice.finish_reason);
      }
      for (const [, call] of [...calls].sort(([a], [b]) => a - b)) {
        const parsed = parseToolArgs(call.json);
        yield {
          type: "tool-call",
          // A server that names no id still needs one to match the result to the call.
          id: call.id || `call_${crypto.randomUUID()}`,
          name: call.name,
          args: parsed.args,
          ...(parsed.invalid ? { invalid: parsed.invalid } : {}),
        };
      }
      // Some servers end a tool turn with `stop`: calls made are calls to answer.
      if (calls.size > 0 && reason === "end") reason = "tool_use";
      yield { type: "stop", reason, ...(Object.keys(usage).length > 0 ? { usage } : {}) };
    },
  };
}

export function createOpenAIAdapter(config: LLMConfig, fetchImpl?: typeof fetch): ModelAdapter {
  return createOpenAICompatibleAdapter(
    {
      url: OPENAI_URL,
      headers: { Authorization: `Bearer ${config.apiKey}` },
      errorOrigin: "openai",
      images: true,
      includeUsage: true,
      maxTokens: OPENAI_MAX_OUTPUT_TOKENS,
    },
    config.model,
    fetchImpl,
  );
}

export function createCustomAdapter(config: LLMConfig, fetchImpl?: typeof fetch): ModelAdapter {
  if (!config.baseUrl) throw new Error("custom provider requires a baseUrl");
  const authHeaderName = config.authHeader?.trim() || "Authorization";
  return createOpenAICompatibleAdapter(
    {
      url: config.baseUrl,
      headers: {
        [authHeaderName]:
          authHeaderName.toLowerCase() === "authorization"
            ? `Bearer ${config.apiKey}`
            : config.apiKey,
        ...(config.extraHeaders ?? {}),
      },
      errorOrigin: "custom",
      // Whether the model reads images is not knowable from here: not sent unless the user says so.
      images: config.imageInput === true,
      includeUsage: false,
      ...(config.extraParams ? { extraParams: config.extraParams } : {}),
    },
    config.model,
    fetchImpl,
  );
}
