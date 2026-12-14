/**
 * The vocabulary of the chat's agent loop (ADR-0018): messages made of parts (text, tool calls,
 * tool results, images), the tools offered, and the events a model streams back. Provider-neutral:
 * each `ModelAdapter` maps it onto its own API.
 */

export type ToolResultContent =
  { type: "text"; text: string } | { type: "image"; mediaType: string; data: string };

export type AgentPart =
  | { type: "text"; text: string }
  | { type: "image"; mediaType: string; data: string }
  | { type: "tool-call"; id: string; name: string; args: Record<string, unknown> }
  | {
      type: "tool-result";
      id: string;
      name: string;
      content: ToolResultContent[];
      isError?: boolean;
    };

/** A tool result travels in a `user` message, as the Anthropic API has it. */
export interface AgentMessage {
  role: "user" | "assistant";
  parts: AgentPart[];
}

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema of the arguments. */
  inputSchema: Record<string, unknown>;
}

export type ModelStopReason = "end" | "tool_use" | "length" | "other";

export interface ModelUsage {
  inputTokens: number;
  outputTokens: number;
}

export type ModelEvent =
  | { type: "text"; delta: string }
  /**
   * A tool call, complete. `invalid` is set when its arguments did not parse as a JSON object;
   * the runner answers it with an error result so the model can retry.
   */
  | { type: "tool-call"; id: string; name: string; args: Record<string, unknown>; invalid?: string }
  | { type: "stop"; reason: ModelStopReason; usage?: Partial<ModelUsage> };

export interface ModelInput {
  system: string;
  messages: AgentMessage[];
  tools: ToolSpec[];
  signal: AbortSignal;
}

export interface ModelAdapter {
  supports: { tools: boolean; images: boolean };
  /** Streams one model response. Rejects with `LLMProviderError` on an API failure. */
  stream(input: ModelInput): AsyncIterable<ModelEvent>;
}

export const isAbortError = (error: unknown): boolean =>
  error instanceof DOMException
    ? error.name === "AbortError"
    : error instanceof Error && error.name === "AbortError";
