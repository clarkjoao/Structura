import { useTranslation } from "react-i18next";
import { useLLMStore } from "../store";

interface ToolHintNoticeProps {
  onOpenSettings: () => void;
}

/**
 * After an agent turn that made no tool call on a model whose tool use was only inferred
 * (ADR-0019): says so, and offers to mark the model as not taking tools or to test it.
 */
export function ToolHintNotice({ onOpenSettings }: ToolHintNoticeProps) {
  const { t } = useTranslation();
  const hint = useLLMStore((state) => state.toolHint);
  const markToolsUnsupported = useLLMStore((state) => state.markToolsUnsupported);
  const dismissToolHint = useLLMStore((state) => state.dismissToolHint);
  if (hint === null) return null;
  return (
    <div
      role="status"
      className="mb-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-xs"
    >
      <p className="font-medium">{t("llmChat.toolHint.title")}</p>
      <p className="text-muted-foreground">{t("llmChat.toolHint.body", { model: hint.model })}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-3">
        <button type="button" className="text-primary underline" onClick={markToolsUnsupported}>
          {t("llmChat.toolHint.mark")}
        </button>
        <button type="button" className="text-primary underline" onClick={onOpenSettings}>
          {t("llmChat.toolHint.test")}
        </button>
        <button type="button" className="text-muted-foreground underline" onClick={dismissToolHint}>
          {t("llmChat.toolHint.dismiss")}
        </button>
      </div>
    </div>
  );
}
