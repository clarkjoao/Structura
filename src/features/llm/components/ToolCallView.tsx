"use client";

import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ToolCallMessagePartProps } from "@assistant-ui/react";
import { cn } from "@/lib/utils";
import { useLLMStore } from "../store";

/** What the adapter hands a tool-call part beside its text (`useAssistantUIAdapter`). */
export interface ToolCallArtifact {
  image?: { mediaType: string; data: string };
  proposalId?: string;
}

const isArtifact = (value: unknown): value is ToolCallArtifact =>
  typeof value === "object" && value !== null;

/** The one argument that says what a call is about: the diagram, the language, the icon. */
function aboutOf(args: Record<string, unknown>): string {
  for (const key of ["newDiagramName", "name", "language", "id"]) {
    const value = args[key];
    if (typeof value === "string" && value) return value;
  }
  return "";
}

/**
 * What a render left for the user to decide (ADR-0018): Keep and Discard while it is pending, what
 * was decided after. The canvas shows the same choice on the elements; both read one suggestion.
 */
function Proposal({ id }: { id: string }) {
  const { t } = useTranslation();
  const suggestion = useLLMStore((state) => state.pendingSuggestions.find((s) => s.id === id));
  const accept = useLLMStore((state) => state.acceptSuggestion);
  const reject = useLLMStore((state) => state.rejectSuggestion);
  if (!suggestion) return null;
  if (suggestion.status !== "pending") {
    return (
      <p className="mt-1 text-[11px] text-muted-foreground">
        {suggestion.status === "accepted" ? t("llmChat.agent.kept") : t("llmChat.agent.discarded")}
      </p>
    );
  }
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <span className="text-[11px] text-muted-foreground">{t("llmChat.agent.awaitingReview")}</span>
      <button
        type="button"
        onClick={() => accept(id)}
        className="rounded-md bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground hover:bg-primary/90"
      >
        {t("llmChat.agent.keep")}
      </button>
      <button
        type="button"
        onClick={() => reject(id)}
        className="rounded-md border border-border px-2 py-0.5 text-[11px] font-medium hover:bg-muted"
      >
        {t("llmChat.agent.discard")}
      </button>
    </div>
  );
}

/**
 * One step of an agent turn (ADR-0018): which tool, whether it ran, failed or is running, what it
 * said (collapsed), the screenshot it took, and the proposal it left.
 */
export function ToolCallView({
  toolName,
  args,
  result,
  isError,
  artifact,
}: ToolCallMessagePartProps) {
  const { t } = useTranslation();
  const running = result === undefined;
  const text = typeof result === "string" ? result : "";
  const extra = isArtifact(artifact) ? artifact : {};
  const about = aboutOf(args);
  const summary = text.split("\n")[0] ?? "";
  return (
    <div
      className={cn(
        "my-1.5 rounded-lg border px-2.5 py-1.5 text-xs",
        isError ? "border-destructive/40 bg-destructive/5" : "border-border/60 bg-background/60",
      )}
      data-tool={toolName}
    >
      <div className="flex items-center gap-1.5">
        {running ? (
          <Loader2
            className="h-3 w-3 shrink-0 animate-spin text-muted-foreground"
            aria-label={t("llmChat.agent.running")}
          />
        ) : isError ? (
          <AlertTriangle className="h-3 w-3 shrink-0 text-destructive" aria-hidden />
        ) : (
          <Check className="h-3 w-3 shrink-0 text-primary" aria-hidden />
        )}
        <span className="font-medium">
          {t(`llmChat.agent.tool.${toolName}`, { defaultValue: toolName })}
        </span>
        {about ? <span className="min-w-0 truncate text-muted-foreground">{about}</span> : null}
      </div>
      {!running && summary ? (
        <p
          className={cn(
            "mt-0.5 break-words",
            isError ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {summary}
        </p>
      ) : null}
      {extra.image ? (
        <img
          src={`data:${extra.image.mediaType};base64,${extra.image.data}`}
          alt={t("llmChat.agent.screenshotAlt")}
          className="mt-1.5 max-h-48 w-full rounded-md border border-border/60 bg-white object-contain"
        />
      ) : null}
      {text.includes("\n") ? (
        <details className="mt-1">
          <summary className="cursor-pointer select-none text-[11px] text-muted-foreground">
            {t("llmChat.agent.details")}
          </summary>
          <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-muted/50 p-2 text-[11px]">
            {text}
          </pre>
        </details>
      ) : null}
      {extra.proposalId ? <Proposal id={extra.proposalId} /> : null}
    </div>
  );
}
