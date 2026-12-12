import {
  usePanelActions,
  usePanelComponents,
  usePanelDiagram,
  usePanelConnections,
  useReadOnlyPanel,
} from "./panelSource";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Eye, EyeOff } from "lucide-react";
import type { LegendOverride } from "@/features/diagram/model";
import { applyLegendOverrides, buildLegend } from "@/features/diagram/utils/legend";
import { cn } from "@/lib/utils";
import { EdgeSampleLine, LegendContent } from "@/features/canvas/nodes/LegendNode";
import { useLegendEntryName } from "@/features/canvas/nodes/useLegendEntryName";
import { CommitField, PanelSection } from "./shell";
import { TechnologyColors } from "./TechnologyColors";

type LegendMode = "auto" | "always" | "never";

const MODES: readonly LegendMode[] = ["auto", "always", "never"];
const EMPTY_OVERRIDES: Readonly<Record<string, LegendOverride>> = {};

const modeOf = (showLegend: boolean | undefined): LegendMode =>
  showLegend === true ? "always" : showLegend === false ? "never" : "auto";
const valueOf = (mode: LegendMode): boolean | undefined =>
  mode === "always" ? true : mode === "never" ? false : undefined;

/**
 * The diagram panel's legend: when it is shown, what each entry is called and whether it is
 * shown, and the colour of each technology. Everything here is generated from the diagram;
 * the author only renames, hides and colours.
 */
export function DiagramLegendSection({ diagramId }: { diagramId: string }) {
  const { t } = useTranslation();
  const nameOf = useLegendEntryName();
  const readOnly = useReadOnlyPanel();
  const diagram = usePanelDiagram();
  const showLegend = diagram?.id === diagramId ? diagram.showLegend : undefined;
  const overrides =
    (diagram?.id === diagramId ? diagram.legendOverrides : undefined) ?? EMPTY_OVERRIDES;
  const { setShowLegend, setLegendOverride } = usePanelActions();
  const components = usePanelComponents();
  const connections = usePanelConnections();

  // What the legend will say, whether or not it is shown yet.
  const legend = useMemo(
    () => buildLegend(components, new Set(Object.keys(components)), Object.values(connections)),
    [components, connections],
  );
  const { visible } = useMemo(() => applyLegendOverrides(legend, overrides), [legend, overrides]);
  const mode = modeOf(showLegend);

  // A reader sees the legend as drawn; choosing what it shows or says is the author's.
  if (readOnly) {
    return (
      <PanelSection title={t("diagramPanel.legend")}>
        <LegendContent legend={visible} overrides={overrides} />
      </PanelSection>
    );
  }

  return (
    <PanelSection title={t("diagramPanel.legend")}>
      <div className="space-y-1.5">
        <div
          role="radiogroup"
          aria-label={t("diagramPanel.legendShow")}
          className="grid grid-cols-3 gap-1 rounded-md border border-border bg-secondary/40 p-1"
        >
          {MODES.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              onClick={() => setShowLegend(diagramId, valueOf(value))}
              className={cn(
                "rounded px-2 py-1 text-xs transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                mode === value
                  ? "bg-card font-medium text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(`diagramPanel.legendModes.${value}`)}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">
          {t(`diagramPanel.legendModeHints.${mode}`)}
        </p>
      </div>

      {legend.communication.length > 0 && (
        <ul className="space-y-1.5" aria-label={t("legend.communication")}>
          {legend.communication.map((entry) => {
            const override = overrides[entry.key];
            const hidden = override?.hidden === true;
            const generated = nameOf(entry);
            return (
              <li
                key={entry.key}
                data-testid="legend-panel-entry"
                data-hidden={hidden || undefined}
                className={cn("flex items-center gap-2", hidden && "opacity-60")}
              >
                <EdgeSampleLine sample={entry.sample} />
                <CommitField
                  ariaLabel={t("diagramPanel.legendEntryName", { name: generated })}
                  value={override?.label ?? ""}
                  placeholder={generated}
                  onCommit={(label) => setLegendOverride(diagramId, entry.key, { label })}
                  className="min-w-0 flex-1"
                />
                <button
                  type="button"
                  aria-pressed={hidden}
                  aria-label={t(
                    hidden ? "diagramPanel.legendShowEntry" : "diagramPanel.legendHideEntry",
                    { name: override?.label || generated },
                  )}
                  title={t(
                    hidden ? "diagramPanel.legendHidden" : "diagramPanel.legendHideEntryHint",
                  )}
                  onClick={() => setLegendOverride(diagramId, entry.key, { hidden: !hidden })}
                  className="rounded p-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                >
                  {hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <TechnologyColors />

      <LegendContent legend={visible} overrides={overrides} />
    </PanelSection>
  );
}
