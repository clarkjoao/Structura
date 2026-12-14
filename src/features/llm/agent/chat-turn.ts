import i18n from "@/infrastructure/i18n/i18n";
import type { ChatMessage, ChatPart } from "../types";
import { createPartsBuilder, toAgentHistory } from "./chat-parts";
import type { ChatAgentHost } from "./host";
import { rasterize, THUMBNAIL_MAX } from "./image";
import { buildAgentSystemPrompt } from "./prompt";
import { MAX_STEPS, runTurn, type ToolOutcome, type TurnStop } from "./run-turn";
import { createChatTools } from "./tools";
import type { ModelAdapter, ModelUsage } from "./types";

/**
 * One user message on the in-app chat, as an agent turn (ADR-0018): the skill as the prompt, the
 * host API as the tools, and what happens kept as parts a thread can show and replay.
 */

export interface ChatTurnInput {
  adapter: ModelAdapter;
  host: ChatAgentHost;
  locale: "en" | "pt-BR";
  /** The thread so far, ending with the user's message. */
  thread: ChatMessage[];
  signal: AbortSignal;
  /** Called as the turn goes, with the parts and text so far (fresh copies). */
  onUpdate: (update: { parts: ChatPart[]; content: string }) => void;
}

export interface ChatTurnOutput {
  parts: ChatPart[];
  content: string;
  usage: ModelUsage;
  stop: TurnStop;
}

/** What a thread keeps of a tool's answer: its text, and a thumbnail drawn after. */
function resultOf(outcome: ToolOutcome) {
  const text = outcome.content.flatMap((c) => (c.type === "text" ? [c.text] : [])).join("\n");
  const hadImage = outcome.content.some((c) => c.type === "image");
  return {
    text: text || (hadImage ? i18n.t("llmChat.agent.screenshotTaken") : ""),
    ...(outcome.isError ? { isError: true } : {}),
    ...(outcome.proposalId ? { proposalId: outcome.proposalId } : {}),
  };
}

export async function runChatAgentTurn(input: ChatTurnInput): Promise<ChatTurnOutput> {
  const { adapter, host, locale, thread, signal, onUpdate } = input;
  const builder = createPartsBuilder();
  const thumbnails: Promise<void>[] = [];
  const emit = () =>
    onUpdate({ parts: builder.parts.map((part) => ({ ...part })), content: builder.content() });

  const result = await runTurn({
    adapter,
    system: buildAgentSystemPrompt({ locale, activeDiagram: host.activeDiagram() }),
    history: toAgentHistory(thread),
    tools: createChatTools({ transport: host.transport, activeDiagram: host.activeDiagram }),
    signal,
    observer: {
      onStep: (step) => builder.setStep(step),
      onText: (text) => {
        builder.setText(text);
        emit();
      },
      onToolStart: (call) => {
        builder.toolStart(call);
        emit();
      },
      onToolEnd: (call, outcome) => {
        builder.toolEnd(call.id, resultOf(outcome));
        emit();
        const image = outcome.content.find((c) => c.type === "image");
        if (image && image.type === "image") {
          // The thread keeps a thumbnail, not the capture: drawn after, without holding the turn.
          thumbnails.push(
            rasterize(image, { max: THUMBNAIL_MAX, quality: 0.7 }).then((thumb) => {
              if (thumb) {
                builder.setImage(call.id, thumb);
                emit();
              }
            }),
          );
        }
      },
    },
  });
  await Promise.all(thumbnails);

  // A turn that ends without the model's answer says why.
  if (result.stop === "max-steps") {
    builder.setStep(MAX_STEPS);
    builder.setText(i18n.t("llmChat.agent.maxSteps", { count: MAX_STEPS }));
  } else if (result.stop === "length") {
    builder.setStep(MAX_STEPS);
    builder.setText(
      [builder.content(), i18n.t("llmChat.agent.cutOff")].filter(Boolean).join("\n\n"),
    );
  } else if (result.stop === "aborted" && builder.parts.length === 0) {
    builder.setText(i18n.t("llmChat.agent.stopped"));
  }
  emit();
  return {
    parts: builder.parts.map((part) => ({ ...part })),
    content: builder.content(),
    usage: result.usage,
    stop: result.stop,
  };
}
