import { useTranslation } from "react-i18next";
import { getStepCount } from "@/features/diagram/utils";
import type { Flow } from "@/features/diagram";

/** A card shows a few tags; the rest are behind the filter above. */
const MAX_CARD_TAGS = 3;

/**
 * What a flow's card says about it: name, description, and how big it is. The editor's list and
 * the viewer's share it, so a flow reads the same wherever it is chosen.
 */
export function FlowCardSummary({
  flow,
  derived,
  participantCount,
}: {
  flow: Flow;
  /** A flow a diagram kind derives (ADR-0014): badged, its order is the steps'. */
  derived: boolean;
  participantCount: number;
}) {
  const { t } = useTranslation();
  const stepCount = getStepCount(flow);
  return (
    <>
      <p className="break-words text-sm font-medium leading-snug text-foreground">
        {flow.name || t("flowPanel.untitled")}
      </p>
      {flow.description && (
        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{flow.description}</p>
      )}
      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {derived && (
          <span
            data-testid="flow-derived-badge"
            title={t("diagramKinds.derivedFlowHint")}
            className="rounded-full bg-primary/10 px-2 py-px text-[11px] text-primary"
          >
            {t("diagramKinds.derivedFlow")}
          </span>
        )}
        <span>{t("flowPanel.stepsCount", { count: stepCount })}</span>
        {participantCount > 0 && (
          <span>{t("flowPanel.participantsCount", { count: participantCount })}</span>
        )}
        {flow.tags?.slice(0, MAX_CARD_TAGS).map((tag) => (
          <span
            key={tag}
            className="rounded-full bg-secondary px-2 py-px text-[11px] text-secondary-foreground"
          >
            {tag}
          </span>
        ))}
        {(flow.tags?.length ?? 0) > MAX_CARD_TAGS && (
          <span className="text-[11px]">+{(flow.tags?.length ?? 0) - MAX_CARD_TAGS}</span>
        )}
      </div>
    </>
  );
}
