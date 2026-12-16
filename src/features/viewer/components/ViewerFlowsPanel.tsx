import { useCallback, useMemo, useRef, useState } from "react";
import { Play, Route } from "lucide-react";
import { useTranslation } from "react-i18next";
import { getFlowParticipants } from "@/features/diagram/utils";
import type { Diagram, Flow } from "@/features/diagram";
import { kindDerivedFlowIds } from "@/features/diagram-kinds/policy";
import { FlowCardSummary } from "@/features/canvas/flow/FlowCardSummary";
import { PanelColumn } from "@/features/canvas/panels/ElementPanel/shell/PanelFrame";
import { PanelHeader } from "@/features/canvas/panels/ElementPanel/shell/PanelHeader";
import { useHandleHighlight } from "@/features/canvas/contexts/HandleHighlightContext";
import { cn } from "@/lib/utils";

interface ViewerFlowsPanelProps {
  diagram: Diagram;
  flows: readonly Flow[];
  /** The flow being read, if any: its card is marked. */
  readingFlowId: string | null;
  onPlay: (flowId: string) => void;
  onClose: () => void;
}

/**
 * The editor's flows list, for a reader: choose a flow and read it. There is nothing to record,
 * import, edit, duplicate or remove — the list is the flows as the author left them, and playing
 * one opens the reading rail on the left, as the invite over the canvas does.
 */
export default function ViewerFlowsPanel({
  diagram,
  flows,
  readingFlowId,
  onPlay,
  onClose,
}: ViewerFlowsPanelProps) {
  const { t } = useTranslation();
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const derivedFlowIds = useMemo(() => kindDerivedFlowIds(diagram), [diagram]);
  const allTags = useMemo(() => [...new Set(flows.flatMap((flow) => flow.tags ?? []))], [flows]);
  const shown = tagFilter ? flows.filter((flow) => flow.tags?.includes(tagFilter)) : flows;

  // Pointing at a card lights what the flow passes through, as it does in the editor.
  const { setHighlight, clearHighlight } = useHandleHighlight();
  const lit = useRef(false);
  const light = useCallback(
    (flow: Flow) => {
      const { componentIds, connectionIds } = getFlowParticipants(flow);
      lit.current = true;
      setHighlight([...connectionIds], [...componentIds]);
    },
    [setHighlight],
  );
  const unlight = useCallback(() => {
    if (!lit.current) return;
    lit.current = false;
    clearHighlight();
  }, [clearHighlight]);

  return (
    <PanelColumn testId="flows-panel">
      <PanelHeader
        icon={<Route className="h-3.5 w-3.5" />}
        typeLabel={t("flows.panelTitle")}
        name={t("flowPanel.listTitle", { count: flows.length })}
        namePlaceholder={t("flows.panelTitle")}
        menu={[]}
        onClose={onClose}
        subheader={
          allTags.length > 0 ? (
            <div
              role="group"
              aria-label={t("flowPanel.filterByTag")}
              className="-mx-1.5 flex gap-1.5 overflow-x-auto px-1.5 pb-1 pt-1 [scrollbar-width:thin]"
            >
              {[null, ...allTags].map((tag) => (
                <button
                  type="button"
                  key={tag ?? "__all"}
                  aria-pressed={tagFilter === tag}
                  onClick={() => setTagFilter(tagFilter === tag ? null : tag)}
                  className={cn(
                    "h-7 shrink-0 whitespace-nowrap rounded-full border px-2.5 text-xs transition-colors",
                    tagFilter === tag
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-border text-foreground hover:bg-accent",
                  )}
                >
                  {tag ?? t("common.all")}
                </button>
              ))}
            </div>
          ) : undefined
        }
      />
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3">
        {shown.map((flow) => {
          const reading = readingFlowId === flow.id;
          return (
            <div
              key={flow.id}
              data-testid="flow-card"
              onMouseEnter={() => light(flow)}
              onMouseLeave={unlight}
              className={cn(
                "rounded-lg border px-3 py-2.5 transition-colors",
                reading ? "border-primary/50 bg-primary/5" : "border-border hover:bg-accent/40",
              )}
            >
              <div className="flex items-start gap-2.5">
                <div className="min-w-0 flex-1 text-left">
                  <FlowCardSummary
                    flow={flow}
                    derived={derivedFlowIds.has(flow.id)}
                    participantCount={getFlowParticipants(flow).componentIds.size}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    unlight();
                    onPlay(flow.id);
                  }}
                  title={t("flows.playTitle")}
                  aria-label={t("viewerFlows.read", { name: flow.name })}
                  className="shrink-0 rounded p-1 text-primary transition-colors hover:bg-accent"
                >
                  <Play className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
        {shown.length === 0 && (
          <p className="px-2 py-8 text-center text-sm text-muted-foreground">
            {tagFilter ? t("flows.emptyTagged") : t("flows.emptyNone")}
          </p>
        )}
      </div>
    </PanelColumn>
  );
}
