import { describe, expect, it, vi } from "vitest";
import { MAX_STEPS, runTurn, type AgentTool, type ToolOutcome } from "./run-turn";
import type { AgentMessage, ModelAdapter, ModelEvent, ModelInput, ModelUsage } from "./types";

type Step = ModelEvent[] | ((input: ModelInput) => AsyncIterable<ModelEvent> | ModelEvent[]);

/** A model that plays `steps` one per call (the last repeats), and records what it was sent. */
function scripted(steps: Step[], supports = { tools: true, images: true }) {
  const inputs: ModelInput[] = [];
  const adapter: ModelAdapter = {
    supports,
    async *stream(input) {
      inputs.push({ ...input, messages: structuredClone(input.messages) });
      const step = steps[Math.min(inputs.length - 1, steps.length - 1)]!;
      const events = typeof step === "function" ? step(input) : step;
      for await (const event of events) yield event;
    },
  };
  return { adapter, inputs };
}

const call = (id: string, name: string, args: Record<string, unknown> = {}): ModelEvent => ({
  type: "tool-call",
  id,
  name,
  args,
});
const stop = (
  reason: "end" | "tool_use" | "length" = "end",
  usage?: Partial<ModelUsage>,
): ModelEvent => ({ type: "stop", reason, ...(usage ? { usage } : {}) });
const text = (delta: string): ModelEvent => ({ type: "text", delta });
const ok = (t: string): ToolOutcome => ({ content: [{ type: "text", text: t }] });
const tool = (name: string, run: AgentTool["run"]): AgentTool => ({
  spec: { name, description: name, inputSchema: { type: "object" } },
  run,
});
const user: AgentMessage = { role: "user", parts: [{ type: "text", text: "draw the checkout" }] };
const live = () => new AbortController();

describe("a chat turn (ADR-0018)", () => {
  it("answers with no tool call in one step", async () => {
    const { adapter } = scripted([
      [text("Hel"), text("lo"), stop("end", { inputTokens: 4, outputTokens: 2 })],
    ]);
    const seen: string[] = [];
    const result = await runTurn({
      adapter,
      system: "s",
      history: [user],
      tools: [],
      signal: live().signal,
      observer: { onText: (t) => seen.push(t) },
    });
    expect(seen).toEqual(["Hel", "Hello"]);
    expect(result).toMatchObject({
      stop: "end",
      text: "Hello",
      usage: { inputTokens: 4, outputTokens: 2 },
    });
    expect(result.messages).toEqual([
      { role: "assistant", parts: [{ type: "text", text: "Hello" }] },
    ]);
  });

  it("validates, renders and looks at the result before answering (spec scenario)", async () => {
    const { adapter, inputs } = scripted([
      [call("1", "structura_validate", { text: "x" }), stop("tool_use")],
      [call("2", "structura_render", { text: "x" }), stop("tool_use")],
      [call("3", "structura_screenshot", { id: "d" }), stop("tool_use")],
      [text("Done."), stop("end")],
    ]);
    const order: string[] = [];
    const run = (name: string): AgentTool =>
      tool(name, async () => {
        order.push(name);
        return name === "structura_screenshot"
          ? { content: [{ type: "image", mediaType: "image/png", data: "AAA" }] }
          : ok(`${name} ok`);
      });
    const result = await runTurn({
      adapter,
      system: "s",
      history: [user],
      tools: [run("structura_validate"), run("structura_render"), run("structura_screenshot")],
      signal: live().signal,
    });
    expect(order).toEqual(["structura_validate", "structura_render", "structura_screenshot"]);
    expect(result.text).toBe("Done.");
    expect(result.stop).toBe("end");
    // The model sees the image in the step after the screenshot, before it answers.
    const last = inputs[3]!.messages;
    const resultMessage = last[last.length - 1]!;
    expect(resultMessage.role).toBe("user");
    expect(resultMessage.parts[0]).toMatchObject({
      type: "tool-result",
      name: "structura_screenshot",
      content: [{ type: "image", data: "AAA" }],
    });
  });

  it("returns a tool's failure to the model, which fixes it and goes on (spec scenario)", async () => {
    const { adapter, inputs } = scripted([
      [call("1", "structura_render", { text: "bad" }), stop("tool_use")],
      [call("2", "structura_render", { text: "good" }), stop("tool_use")],
      [text("Fixed."), stop("end")],
    ]);
    const render = tool("structura_render", async (args) =>
      args["text"] === "bad"
        ? { content: [{ type: "text", text: "MMD_C4_UNREAD_LINE at line 2" }], isError: true }
        : ok("drew it"),
    );
    const result = await runTurn({
      adapter,
      system: "s",
      history: [user],
      tools: [render],
      signal: live().signal,
    });
    expect(result.text).toBe("Fixed.");
    expect(inputs[1]!.messages[2]!.parts[0]).toMatchObject({
      type: "tool-result",
      isError: true,
      content: [{ type: "text", text: "MMD_C4_UNREAD_LINE at line 2" }],
    });
  });

  it("runs the calls of one message in order, each with its own result", async () => {
    const { adapter, inputs } = scripted([
      [call("a", "t", { n: 1 }), call("b", "t", { n: 2 }), stop("tool_use")],
      [text("ok"), stop("end")],
    ]);
    const seen: number[] = [];
    const t = tool("t", async (args) => {
      seen.push(args["n"] as number);
      return ok(`r${args["n"]}`);
    });
    await runTurn({ adapter, system: "s", history: [user], tools: [t], signal: live().signal });
    expect(seen).toEqual([1, 2]);
    const results = inputs[1]!.messages[2]!.parts.map((p) =>
      p.type === "tool-result" ? [p.id, p.content] : null,
    );
    expect(results).toEqual([
      ["a", [{ type: "text", text: "r1" }]],
      ["b", [{ type: "text", text: "r2" }]],
    ]);
  });

  it("answers an unknown tool, unreadable arguments and a thrown error as results", async () => {
    const { adapter, inputs } = scripted([
      [
        call("1", "nope"),
        {
          type: "tool-call",
          id: "2",
          name: "t",
          args: {},
          invalid: "The arguments are not valid JSON.",
        },
        call("3", "t"),
        stop("tool_use"),
      ],
      [text("ok"), stop("end")],
    ]);
    const t = tool("t", async () => {
      throw new Error("boom");
    });
    await runTurn({ adapter, system: "s", history: [user], tools: [t], signal: live().signal });
    const [unknown, invalid, thrown] = inputs[1]!.messages[2]!.parts as Array<{
      isError?: boolean;
      content: Array<{ text: string }>;
    }>;
    expect(unknown!.content[0]!.text).toMatch(/no tool "nope".*tools are: t/);
    expect(invalid!.content[0]!.text).toMatch(/could not be read.*not valid JSON/);
    expect(thrown!.content[0]!.text).toBe("boom");
    for (const r of [unknown, invalid, thrown]) expect(r!.isError).toBe(true);
  });

  it("ends at the step limit with the tool results the model has not answered (spec scenario)", async () => {
    const { adapter, inputs } = scripted([[call("x", "t"), stop("tool_use")]]);
    const t = tool("t", async () => ok("again"));
    const result = await runTurn({
      adapter,
      system: "s",
      history: [user],
      tools: [t],
      signal: live().signal,
    });
    expect(MAX_STEPS).toBe(12);
    expect(inputs).toHaveLength(12);
    expect(result.stop).toBe("max-steps");
    expect(result.messages[result.messages.length - 1]!.role).toBe("user");
  });

  it("stops when the user does: the running tool is aborted, the rest are answered as stopped (spec scenario)", async () => {
    const control = live();
    const { adapter } = scripted([[call("1", "slow"), call("2", "later"), stop("tool_use")]]);
    const later = vi.fn(async () => ok("never"));
    const slow = tool(
      "slow",
      (_args, { signal }) =>
        new Promise((resolve) => {
          signal.addEventListener("abort", () =>
            resolve({ content: [{ type: "text", text: "cut" }], isError: true }),
          );
          // The user presses Stop while the tool is running.
          control.abort();
        }),
    );
    const result = await runTurn({
      adapter,
      system: "s",
      history: [user],
      tools: [slow, tool("later", later)],
      signal: control.signal,
    });
    expect(result.stop).toBe("aborted");
    expect(later).not.toHaveBeenCalled();
    const results = result.messages[1]!.parts;
    expect(results).toHaveLength(2);
    expect(results[1]).toMatchObject({ id: "2", isError: true });
  });

  it("stops in the middle of a model response and keeps what it said", async () => {
    const control = live();
    const { adapter } = scripted([
      async function* () {
        yield text("Thinking");
        control.abort();
        throw new DOMException("aborted", "AbortError");
      },
    ]);
    const result = await runTurn({
      adapter,
      system: "s",
      history: [user],
      tools: [],
      signal: control.signal,
    });
    expect(result.stop).toBe("aborted");
    expect(result.text).toBe("Thinking");
    expect(result.messages).toEqual([
      { role: "assistant", parts: [{ type: "text", text: "Thinking" }] },
    ]);
  });

  it("does not call the model when it is already stopped", async () => {
    const control = live();
    control.abort();
    const { adapter, inputs } = scripted([[text("x"), stop()]]);
    const result = await runTurn({
      adapter,
      system: "s",
      history: [user],
      tools: [],
      signal: control.signal,
    });
    expect(result.stop).toBe("aborted");
    expect(inputs).toHaveLength(0);
  });

  it("lets a model API failure through", async () => {
    const { adapter } = scripted([
      () => ({
        [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(new Error("401")) }),
      }),
    ]);
    await expect(
      runTurn({ adapter, system: "s", history: [user], tools: [], signal: live().signal }),
    ).rejects.toThrow("401");
  });

  it("reports a response cut at the output ceiling", async () => {
    const { adapter } = scripted([[text("partial"), stop("length")]]);
    const result = await runTurn({
      adapter,
      system: "s",
      history: [user],
      tools: [],
      signal: live().signal,
    });
    expect(result.stop).toBe("length");
  });

  it("sums the usage of every step and tells tools whether images are welcome", async () => {
    const seen: boolean[] = [];
    const { adapter } = scripted(
      [
        [call("1", "t"), stop("tool_use", { inputTokens: 10, outputTokens: 3 })],
        [text("ok"), stop("end", { inputTokens: 14, outputTokens: 2 })],
      ],
      { tools: true, images: false },
    );
    const t = tool("t", async (_a, ctx) => {
      seen.push(ctx.images);
      return ok("x");
    });
    const result = await runTurn({
      adapter,
      system: "s",
      history: [user],
      tools: [t],
      signal: live().signal,
    });
    expect(result.usage).toEqual({ inputTokens: 24, outputTokens: 5 });
    expect(seen).toEqual([false]);
  });

  it("makes tool call ids unique, for a server that reuses or omits them", async () => {
    const { adapter, inputs } = scripted([
      [call("call_0", "t"), call("call_0", "t"), stop("tool_use")],
      [call("call_0", "t"), call("", "t"), stop("tool_use")],
      [text("ok"), stop("end")],
    ]);
    const t = tool("t", async () => ok("r"));
    const result = await runTurn({
      adapter,
      system: "s",
      history: [user],
      tools: [t],
      signal: live().signal,
    });
    const ids = result.messages.flatMap((m) =>
      m.parts.flatMap((p) => (p.type === "tool-call" ? [p.id] : [])),
    );
    expect(new Set(ids).size).toBe(4);
    expect(ids[0]).toBe("call_0");
    // Every result answers the id the model is shown for its call.
    const answered = result.messages.flatMap((m) =>
      m.parts.flatMap((p) => (p.type === "tool-result" ? [p.id] : [])),
    );
    expect(answered).toEqual(ids);
    expect(inputs).toHaveLength(3);
  });

  it("does not reuse an id the thread already holds", async () => {
    const earlier: AgentMessage[] = [
      user,
      { role: "assistant", parts: [{ type: "tool-call", id: "call_0", name: "t", args: {} }] },
      { role: "user", parts: [{ type: "tool-result", id: "call_0", name: "t", content: [] }] },
    ];
    const { adapter } = scripted([
      [call("call_0", "t"), stop("tool_use")],
      [text("ok"), stop("end")],
    ]);
    const result = await runTurn({
      adapter,
      system: "s",
      history: earlier,
      tools: [tool("t", async () => ok("r"))],
      signal: live().signal,
    });
    const first = result.messages[0]!.parts[0]!;
    expect(first.type === "tool-call" && first.id).not.toBe("call_0");
  });
});
