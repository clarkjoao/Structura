import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";
import { useAgentReviewPolicy } from "@/features/host-api/review-policy";

/**
 * "Review what agents draw" (ADR-0018): when on, everything an AI agent draws is left marked with
 * Keep and Discard, whatever the agent asked. Shared by the agent chip and the chat settings.
 */
export function AgentReviewSwitch() {
  const { t } = useTranslation();
  const id = useId();
  const requireReview = useAgentReviewPolicy((state) => state.requireReview);
  const setRequireReview = useAgentReviewPolicy((state) => state.setRequireReview);
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="space-y-0.5">
        <label htmlFor={id} className="text-sm font-medium">
          {t("agentBridge.review.label")}
        </label>
        <p className="text-xs text-muted-foreground">{t("agentBridge.review.hint")}</p>
      </div>
      <Switch id={id} checked={requireReview} onCheckedChange={setRequireReview} />
    </div>
  );
}
