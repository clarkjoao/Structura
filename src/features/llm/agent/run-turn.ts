import {
  isAbortError,
  type AgentMessage,
  type AgentPart,
  type ModelAdapter,
  type ModelEvent,
  type ModelUsage,
  type ToolResultContent,
  type ToolSpec,
} from "./types";

/**
 * Model calls one user message may cost (ADR-0018): the reply plus what its tools need. Past it the
 * turn ends and says so, so a model that keeps calling tools cannot run up the user's bill.
 */
export const MAX_STEPS = 12;

export interface ToolOutcome {
  content: ToolResultContent[];
  isError?: boolean;
  /** The proposal a render left for the user to review (ADR-0018), for the chat to offer. */
  proposalId?: string;
}

export interface ToolContext {
  signal: AbortSignal;
  /** Whether the model can read an image; a tool returns text only when it cannot. */
  images: boolean;
}

export interface AgentTool {
  spec: ToolSpec;
  run(args: Record<string, unknown>, context: ToolContext): Promise<ToolOutcome>;
}

export interface ToolCallInfo {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface TurnObserver {
  /** A model call is starting (0 for the first). */
  onStep?(step: number): void;
  /** The text of the assistant message being streamed, so far. */
  onText?(text: string): void;
  onToolStart?(call: ToolCallInfo): void;
  onToolEnd?(call: ToolCallInfo, outcome: ToolOutcome): void;
}

export interface TurnInput {
  adapter: ModelAdapter;
  system: string;
  /** The thread so far, ending with the user's message. */
  history: AgentMessage[];
  tools: AgentTool[];
  signal: AbortSignal;
  maxSteps?: number;
  observer?: TurnObserver;
}

export type TurnStop = "end" | "length" | "max-steps" | "aborted";

export interface TurnResult {
  /** What this turn added to the thread: assistant messages and the tool results between them. */
  messages: AgentMessage[];
  /** The text of the last assistant message. */
  text: string;
  usage: ModelUsage;
  stop: TurnStop;
}

const textResult = (text: string, isError = false): ToolOutcome => ({
  content: [{ type: "text", text }],
  ...(isError ? { isError: true } : {}),
});

type ToolCallEvent = Extract<ModelEvent, { type: "tool-call" }>;

async function runCall(
  call: ToolCallEvent,
  tools: readonly AgentTool[],
  context: ToolContext,
): Promise<ToolOutcome> {
  if (call.invalid) {
    return textResult(
      `The arguments of ${call.name} could not be read: ${call.invalid} Call it again with valid JSON.`,
      true,
    );
  }
  const tool = tools.find((candidate) => candidate.spec.name === call.name);
  if (!tool) {
    const names = tools.map((candidate) => candidate.spec.name).join(", ");
    return textResult(`There is no tool "${call.name}". The tools are: ${names}.`, true);
  }
  try {
    return await tool.run(call.args, context);
  } catch (error) {
    // A failure is the model's to read and fix, not the turn's to die of.
    return textResult(error instanceof Error ? error.message : String(error), true);
  }
}

/**
 * One user message on the chat (ADR-0018): the model streams, the tool calls it makes run in
 * order, their results go back, and it streams again — until it stops with no tool call, the step
 * limit is reached, or the signal aborts. A tool that fails returns an error result and the loop
 * goes on; only a model API failure throws. Every tool call in the thread has a result, even when
 * the user stopped it, so the thread stays valid for the next message.
 */
export async function runTurn(input: TurnInput): Promise<TurnResult> {
  const { adapter, system, history, tools, signal, observer } = input;
  const maxSteps = input.maxSteps ?? MAX_STEPS;
  const specs = tools.map((tool) => tool.spec);
  const context: ToolContext = { signal, images: adapter.supports.images };
  const added: AgentMessage[] = [];
  const usage: ModelUsage = { inputTokens: 0, outputTokens: 0 };
  let text = "";

  const finish = (stop: TurnStop): TurnResult => ({ messages: added, text, usage, stop });

  // A call's id ties its result to it, and the chat's UI breaks on two the same in one message. A
  // server that restarts its ids on each response (`call_0` again) or sends none is made unique.
  const used = new Set(
    history.flatMap((message) =>
      message.parts.flatMap((p) => (p.type === "tool-call" ? [p.id] : [])),
    ),
  );
  const uniqueId = (id: string): string => {
    const base = id || "call";
    let candidate = base;
    for (let n = 2; used.has(candidate); n += 1) candidate = `${base}-${n}`;
    used.add(candidate);
    return candidate;
  };

  for (let step = 0; step < maxSteps; step += 1) {
    text = "";
    const calls: ToolCallEvent[] = [];
    let reason: "end" | "length" | "other" = "end";
    let aborted = signal.aborted;

    if (!aborted) {
      observer?.onStep?.(step);
      try {
        const stream = adapter.stream({
          system,
          messages: [...history, ...added],
          tools: specs,
          signal,
        });
        for await (const event of stream) {
          if (event.type === "text") {
            text += event.delta;
            observer?.onText?.(text);
          } else if (event.type === "tool-call") {
            calls.push({ ...event, id: uniqueId(event.id) });
          } else {
            if (event.reason === "length") reason = "length";
            usage.inputTokens += event.usage?.inputTokens ?? 0;
            usage.outputTokens += event.usage?.outputTokens ?? 0;
          }
        }
      } catch (error) {
        if (!(isAbortError(error) || signal.aborted)) throw error;
        aborted = true;
      }
    }

    const parts: AgentPart[] = [
      ...(text ? [{ type: "text" as const, text }] : []),
      ...calls.map((call) => ({
        type: "tool-call" as const,
        id: call.id,
        name: call.name,
        args: call.args,
      })),
    ];
    if (parts.length > 0) added.push({ role: "assistant", parts });
    if (calls.length === 0)
      return finish(aborted ? "aborted" : reason === "length" ? "length" : "end");

    const results: AgentPart[] = [];
    for (const call of calls) {
      const info = { id: call.id, name: call.name, args: call.args };
      let outcome: ToolOutcome;
      if (aborted || signal.aborted) {
        aborted = true;
        outcome = textResult("Stopped by the user before it ran.", true);
      } else {
        observer?.onToolStart?.(info);
        outcome = await runCall(call, tools, context);
        observer?.onToolEnd?.(info, outcome);
      }
      results.push({
        type: "tool-result",
        id: call.id,
        name: call.name,
        content: outcome.content,
        ...(outcome.isError ? { isError: true } : {}),
      });
    }
    added.push({ role: "user", parts: results });
    if (aborted || signal.aborted) return finish("aborted");
  }
  return finish("max-steps");
}
