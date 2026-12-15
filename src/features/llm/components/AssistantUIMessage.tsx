"use client";

import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { enUS, ptBR } from "date-fns/locale";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { useAuiState, MessagePrimitive } from "@assistant-ui/react";
import { ToolCallView } from "./ToolCallView";

const COLLAPSE_THRESHOLD = 500;

function getPartText(message: { parts: readonly unknown[] }): string {
  for (const part of message.parts) {
    if (
      part &&
      typeof part === "object" &&
      "type" in part &&
      (part as { type: unknown }).type === "text" &&
      "text" in part &&
      typeof (part as { text: unknown }).text === "string"
    ) {
      return (part as { text: string }).text;
    }
  }
  return "";
}

export function UserMessageComponent() {
  const { i18n } = useTranslation();
  const message = useAuiState((s) => s.message);
  const locale = i18n.language === "pt-BR" ? ptBR : enUS;
  const timeAgo = formatDistanceToNow(message.createdAt, { addSuffix: true, locale });
  const text = getPartText(message);

  return (
    <div className="flex w-full min-w-0 justify-end">
      <div className="group relative max-w-[85%] min-w-0 pb-5">
        <div className="rounded-2xl bg-primary px-4 py-2.5 text-sm text-primary-foreground whitespace-pre-wrap break-words [overflow-wrap:anywhere] shadow-sm">
          <span>{text || " "}</span>
        </div>
        <span className="absolute -bottom-1 left-0 select-none whitespace-nowrap text-[10px] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
          {timeAgo}
        </span>
      </div>
    </div>
  );
}

/** The tokens an agent turn used, when the message carries them (ADR-0018). */
function usageOf(message: { metadata?: { custom?: unknown } }) {
  const custom = message.metadata?.custom;
  if (typeof custom !== "object" || custom === null || !("usage" in custom)) return null;
  const usage = (custom as { usage?: { inputTokens?: unknown; outputTokens?: unknown } }).usage;
  return typeof usage?.inputTokens === "number" && typeof usage.outputTokens === "number"
    ? { input: usage.inputTokens, output: usage.outputTokens }
    : null;
}

export function AssistantMessageComponent() {
  const { t, i18n } = useTranslation();
  const message = useAuiState((s) => s.message);
  const text = getPartText(message);
  const isStreaming = message.status?.type === "running";
  const locale = i18n.language === "pt-BR" ? ptBR : enUS;
  const timeAgo = formatDistanceToNow(message.createdAt, { addSuffix: true, locale });
  const [isExpanded, setIsExpanded] = useState(false);
  // An agent turn is its steps: never folded, and not a skeleton once the first one appears.
  const hasSteps = message.parts.some((part) => part.type === "tool-call");
  const isLong = !isStreaming && !hasSteps && text.length > COLLAPSE_THRESHOLD;
  const usage = isStreaming ? null : usageOf(message);

  if (isStreaming && text.length === 0 && !hasSteps) {
    return (
      <div className="flex w-full min-w-0 justify-start">
        <div className="group relative max-w-[85%] min-w-0 pb-5">
          <div className="rounded-2xl bg-secondary/60 px-4 py-3 text-secondary-foreground ring-1 ring-border/40">
            <ThinkingLabel />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex w-full min-w-0 justify-start">
      <div className="group relative max-w-[90%] min-w-0 pb-5">
        <div className="rounded-2xl bg-secondary/60 px-4 py-3 text-secondary-foreground ring-1 ring-border/40">
          <div className={cn("relative", !isExpanded && isLong && "max-h-52 overflow-hidden")}>
            {/* MessagePrimitive.Parts renders each part with the correct
                provider context, including the smooth streaming animation
                and markdown rendering for text parts. */}
            <MessagePrimitive.Parts components={{ tools: { Fallback: ToolCallView } }} />
            {!isExpanded && isLong ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-secondary/95 to-transparent" />
            ) : null}
          </div>
          {isLong ? (
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="mt-1.5 text-[11px] text-primary hover:underline"
            >
              {isExpanded ? "Show less" : "Show more"}
            </button>
          ) : null}
        </div>
        <span className="absolute -bottom-1 left-0 select-none whitespace-nowrap text-[10px] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
          {timeAgo}
          {usage
            ? ` · ${t("llmChat.agent.usage", { input: usage.input.toLocaleString(), output: usage.output.toLocaleString() })}`
            : ""}
        </span>
      </div>
    </div>
  );
}

/** The reply has not started: one quiet line, like the chats people know, not a block of bars. */
function ThinkingLabel() {
  const { t } = useTranslation();
  return (
    <div role="status" className="flex items-center gap-2 py-0.5 text-sm text-muted-foreground">
      <span className="flex gap-0.5" aria-hidden="true">
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary/60"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </span>
      <span>{t("llmChat.thinking")}</span>
    </div>
  );
}
