import type { RecordedCapabilities } from "../types";
import { inferCapabilities } from "./capabilities";
import { completionUrl, requestHeaders, type EndpointSource } from "./endpoints";
import { failureFromResponse, failureFromThrown, redact, type ConnectionFailure } from "./failure";
import { listModels, type ModelInfo } from "./models";

/**
 * Test connection (ADR-0019): the model list (reachable, key accepted, CORS), then one tiny
 * completion with one dummy tool for the chosen model. The result is structured, for a checklist,
 * and carries no secret: the key is redacted from every line the server sent back, and nothing
 * here logs.
 */
export interface TestConnectionResult {
  /** The endpoint answered a request from this page (false for CORS and network failures). */
  reachable: boolean;
  /** The key was accepted; undefined when no call got far enough to say. */
  authOk: boolean | undefined;
  /** The endpoint's models; undefined when it has no list or it could not be read. */
  models: ModelInfo[] | undefined;
  /** The chosen model is in the list; undefined without a list. */
  modelListed: boolean | undefined;
  /** The chosen model completed one request. */
  completed: boolean;
  /** The model made the tool call (true), answered in prose or refused tools (false), not tried (undefined). */
  tools: boolean | undefined;
  /** From the list or the curated table; not probed. */
  images: boolean | undefined;
  error?: ConnectionFailure;
}

export interface TestConnectionInput extends EndpointSource {
  model: string;
}

export interface TestConnectionOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const PING_TOOL = {
  name: "ping",
  description: "Reports that the connection works. Call it once.",
};
const PROMPT = "Call the ping tool now.";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function requestBody(source: TestConnectionInput): string {
  if (source.provider === "anthropic") {
    return JSON.stringify({
      model: source.model,
      max_tokens: 64,
      messages: [{ role: "user", content: PROMPT }],
      tools: [{ ...PING_TOOL, input_schema: { type: "object", properties: {} } }],
      tool_choice: { type: "any" },
    });
  }
  return JSON.stringify({
    model: source.model,
    stream: false,
    // The newest OpenAI models take another name for the ceiling: the call is cheap without one.
    ...(source.provider === "openai" ? {} : { max_tokens: 64 }),
    messages: [{ role: "user", content: PROMPT }],
    tools: [
      {
        type: "function",
        function: { ...PING_TOOL, parameters: { type: "object", properties: {} } },
      },
    ],
  });
}

function madeToolCall(body: unknown): boolean {
  if (!isRecord(body)) return false;
  if (Array.isArray(body.content)) {
    return body.content.some((block) => isRecord(block) && block.type === "tool_use");
  }
  const choice = Array.isArray(body.choices) ? body.choices[0] : undefined;
  const message = isRecord(choice) && isRecord(choice.message) ? choice.message : undefined;
  const calls = message?.tool_calls;
  return Array.isArray(calls) && calls.length > 0;
}

/** A server that refuses the request because the model has no tools says so in its error. */
const REFUSES_TOOLS = /tool|function[ _]call/i;

export async function testConnection(
  source: TestConnectionInput,
  options: TestConnectionOptions = {},
): Promise<TestConnectionResult> {
  const doFetch = options.fetchImpl ?? ((...args) => fetch(...args));
  const result: TestConnectionResult = {
    reachable: false,
    authOk: undefined,
    models: undefined,
    modelListed: undefined,
    completed: false,
    tools: undefined,
    images: undefined,
  };

  // 1. The list: reachable, key accepted, CORS. A gateway with no list is not a failure.
  const list = await listModels(source, { fetchImpl: doFetch, force: true });
  if (list.ok) {
    result.reachable = true;
    result.models = list.models;
    const entry = list.models.find((m) => m.id === source.model);
    result.modelListed = source.model === "" ? undefined : entry !== undefined;
    result.images = entry?.capabilities.images;
  } else if (list.error.kind === "cors" || list.error.kind === "network") {
    return { ...result, error: list.error };
  } else if (list.error.kind === "auth") {
    return { ...result, reachable: true, authOk: false, error: list.error };
  } else {
    result.reachable = true;
  }
  result.images ??= inferCapabilities(source.preset, source.provider, { id: source.model }).images;

  const url = completionUrl(source);
  if (source.model.trim() === "" || !url) {
    return {
      ...result,
      error: {
        kind: "http",
        hint: url ? "llmChat.connection.hint.noModel" : "llmChat.connection.hint.noBaseUrl",
      },
    };
  }

  // 2. One tiny completion with one dummy tool, for the chosen model.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 30_000);
  try {
    let response: Response;
    try {
      response = await doFetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json", ...requestHeaders(source) },
        body: requestBody(source),
      });
    } catch (error) {
      return { ...result, error: failureFromThrown(error, source.preset, source.apiKey) };
    }
    if (!response.ok) {
      const failure = await failureFromResponse(response, source.apiKey);
      if (failure.kind === "auth")
        return { ...result, reachable: true, authOk: false, error: failure };
      if ([400, 404, 422].includes(response.status) && REFUSES_TOOLS.test(failure.detail ?? "")) {
        return {
          ...result,
          reachable: true,
          authOk: true,
          tools: false,
          error: { ...failure, hint: "llmChat.connection.hint.noToolSupport" },
        };
      }
      return { ...result, reachable: true, error: failure };
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return {
        ...result,
        reachable: true,
        authOk: true,
        error: { kind: "http", hint: "llmChat.connection.hint.badReply" },
      };
    }
    return {
      ...result,
      reachable: true,
      authOk: true,
      completed: true,
      tools: madeToolCall(body),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * What a test says about the chosen model, in the shape a connection stores. Null when it learned
 * nothing (the call failed before the model answered).
 */
export function recordedFromTest(
  model: string,
  result: TestConnectionResult,
): RecordedCapabilities | null {
  if (result.tools === undefined && result.images === undefined) return null;
  return {
    model,
    ...(result.tools !== undefined ? { tools: result.tools } : {}),
    ...(result.images !== undefined ? { images: result.images } : {}),
    ...(result.tools !== undefined ? { tested: true } : {}),
  };
}
