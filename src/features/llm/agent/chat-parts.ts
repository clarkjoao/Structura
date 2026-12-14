import type { ChatMessage, ChatPart, ChatToolResult } from "../types";
import type { AgentMessage, AgentPart } from "./types";

/**
 * An agent turn as a thread keeps it (ADR-0018): `ChatPart`s in order, built as the turn runs and
 * read back into model messages on the next one.
 */

export interface PartsBuilder {
  readonly parts: ChatPart[];
  setStep(step: number): void;
  /** The text of the current step, so far. */
  setText(text: string): void;
  toolStart(call: { id: string; name: string; args: Record<string, unknown> }): void;
  toolEnd(id: string, result: ChatToolResult): void;
  /** Attaches a thumbnail to a finished call, once it has been drawn. */
  setImage(id: string, image: { mediaType: string; data: string }): void;
  /** All the text of the turn, the part a reader and a thread title use. */
  content(): string;
}

export function createPartsBuilder(): PartsBuilder {
  const parts: ChatPart[] = [];
  let step = 0;
  return {
    parts,
    setStep(next) {
      step = next;
    },
    setText(text) {
      const existing = parts.find((p) => p.type === "text" && p.step === step);
      if (existing && existing.type === "text") existing.text = text;
      else if (text) parts.push({ type: "text", step, text });
    },
    toolStart(call) {
      parts.push({ type: "tool-call", step, status: "running", ...call });
    },
    toolEnd(id, result) {
      const part = parts.find((p) => p.type === "tool-call" && p.id === id);
      if (part && part.type === "tool-call") {
        part.status = result.isError ? "error" : "done";
        part.result = result;
      }
    },
    setImage(id, image) {
      const part = parts.find((p) => p.type === "tool-call" && p.id === id);
      if (part && part.type === "tool-call" && part.result) part.result = { ...part.result, image };
    },
    content: () => parts.flatMap((p) => (p.type === "text" && p.text ? [p.text] : [])).join("\n\n"),
  };
}

/** Said to the model about a call whose result was never recorded (the turn was cut off). */
const INTERRUPTED = "This call did not finish: the turn was interrupted.";
/** An image from an earlier turn is not sent again; the model is told it existed. */
const OLD_IMAGE = "(A screenshot was returned here; it is not resent.)";

function stepsOf(parts: readonly ChatPart[]): ChatPart[][] {
  const steps = new Map<number, ChatPart[]>();
  for (const part of parts) steps.set(part.step, [...(steps.get(part.step) ?? []), part]);
  return [...steps].sort(([a], [b]) => a - b).map(([, list]) => list);
}

/**
 * The thread as model messages. A message of the single-shot path is its text. An agent turn is
 * rebuilt step by step: the assistant's text and calls, then a user message with each call's
 * result — a call with none gets an error result, so the thread is valid whatever happened. Images
 * of earlier turns are not resent.
 */
export function toAgentHistory(messages: readonly ChatMessage[]): AgentMessage[] {
  const out: AgentMessage[] = [];
  for (const message of messages) {
    if (message.role === "user" || !message.parts) {
      if (message.content.trim()) {
        out.push({ role: message.role, parts: [{ type: "text", text: message.content }] });
      }
      continue;
    }
    for (const step of stepsOf(message.parts)) {
      const text = step.flatMap((p) => (p.type === "text" && p.text ? [p.text] : [])).join("\n");
      const calls = step.flatMap((p) => (p.type === "tool-call" ? [p] : []));
      const assistant: AgentPart[] = [
        ...(text ? [{ type: "text" as const, text }] : []),
        ...calls.map((c) => ({ type: "tool-call" as const, id: c.id, name: c.name, args: c.args })),
      ];
      if (assistant.length === 0) continue;
      out.push({ role: "assistant", parts: assistant });
      if (calls.length > 0) {
        out.push({
          role: "user",
          parts: calls.map((c) => ({
            type: "tool-result" as const,
            id: c.id,
            name: c.name,
            content: [
              { type: "text" as const, text: c.result?.text || (c.result ? "" : INTERRUPTED) },
              ...(c.result?.image ? [{ type: "text" as const, text: OLD_IMAGE }] : []),
            ],
            ...(c.result?.isError || !c.result ? { isError: true } : {}),
          })),
        });
      }
    }
  }
  return out;
}
