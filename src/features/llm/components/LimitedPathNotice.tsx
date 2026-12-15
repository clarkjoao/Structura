import { Info } from "lucide-react";
import { useTranslation } from "react-i18next";
import { getChatAgentHost } from "../agent/host";
import { limitedReason } from "../connections/capabilities";
import { useLLMStore } from "../store";

interface LimitedPathNoticeProps {
  onOpenSettings: () => void;
}

/**
 * The single-shot path, named (ADR-0019): when the connection cannot use tools the chat still
 * works as it did, and the composer says it is for simple edits, why, and where to change that.
 * Nothing shows for an agent, or in an app with no host API (where no connection would be one).
 */
export function LimitedPathNotice({ onOpenSettings }: LimitedPathNoticeProps) {
  const { t } = useTranslation();
  const config = useLLMStore((state) => state.config);
  const reason = limitedReason(config);
  if (reason === null || getChatAgentHost() === null) return null;
  return (
    <div
      role="note"
      data-reason={reason}
      className="mb-2 flex items-start gap-2 rounded-md border border-border bg-muted/50 px-2.5 py-2 text-xs"
    >
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{t("llmChat.limited.title")}</p>
        <p className="text-muted-foreground">{t(`llmChat.limited.reason.${reason}`)}</p>
        <button type="button" className="mt-1 text-primary underline" onClick={onOpenSettings}>
          {t("llmChat.limited.action")}
        </button>
      </div>
    </div>
  );
}
