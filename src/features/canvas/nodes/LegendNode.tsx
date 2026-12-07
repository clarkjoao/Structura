import { memo } from "react";
import { useTranslation } from "react-i18next";
import type { LegendOverride } from "@/features/diagram/model/diagram.types";
import { useLegendEntryName } from "./useLegendEntryName";
import { EdgeMarker } from "@/features/diagram/enums";
import { isLegendEmpty, type EdgeSample, type LegendModel } from "@/features/diagram/utils/legend";
import { DEFAULT_STROKE, strokeDasharrayByStyle } from "../edges/edgeStroke";
import { cn } from "@/lib/utils";
import type { LegendNodeData } from "../core/legendNode";

const SWATCH_NEUTRAL = "#64748b";
const SAMPLE_W = 32;
const SAMPLE_H = 10;

function markerPath(marker: EdgeMarker, tipX: number, direction: 1 | -1): string | null {
  if (marker === EdgeMarker.None) return null;
  const y = SAMPLE_H / 2;
  const back = tipX - direction * 5;
  return marker === EdgeMarker.ArrowClosed
    ? `M ${tipX} ${y} L ${back} ${y - 3} L ${back} ${y + 3} Z`
    : `M ${back} ${y - 3} L ${tipX} ${y} L ${back} ${y + 3}`;
}

/** A short line drawn as the canvas draws the entry's edges: colour, dash, width and ends. */
export function EdgeSampleLine({ sample }: { sample: EdgeSample }) {
  const stroke = sample.color ?? DEFAULT_STROKE;
  const dash = strokeDasharrayByStyle[sample.strokeStyle] ?? (sample.animated ? "5 3" : undefined);
  const width = Math.min(Math.max(sample.strokeWidth, 1), 4);
  const start = markerPath(sample.markerStart, 1, -1);
  const end = markerPath(sample.markerEnd, SAMPLE_W - 1, 1);
  const y = SAMPLE_H / 2;
  return (
    <svg
      aria-hidden
      width={SAMPLE_W}
      height={SAMPLE_H}
      className="shrink-0"
      data-testid="legend-edge-sample"
      data-marker-start={sample.markerStart}
      data-marker-end={sample.markerEnd}
    >
      <line
        x1={start ? 4 : 1}
        y1={y}
        x2={end ? SAMPLE_W - 4 : SAMPLE_W - 1}
        y2={y}
        stroke={stroke}
        strokeWidth={width}
        strokeDasharray={dash}
        strokeLinecap="round"
      />
      {start && (
        <path
          d={start}
          stroke={stroke}
          fill={sample.markerStart === EdgeMarker.ArrowClosed ? stroke : "none"}
          strokeWidth={1.2}
        />
      )}
      {end && (
        <path
          d={end}
          stroke={stroke}
          fill={sample.markerEnd === EdgeMarker.ArrowClosed ? stroke : "none"}
          strokeWidth={1.2}
        />
      )}
    </svg>
  );
}

/** What a reader can do with an entry: only the viewer's overlay passes these. */
export interface LegendEntryInteraction {
  activeKey: string | null;
  pinnedKey: string | null;
  disabled?: boolean;
  onHover: (key: string | null) => void;
  onToggle: (key: string) => void;
}

interface LegendContentProps {
  /** The legend as readers see it: hidden entries already left out. */
  legend: LegendModel;
  overrides?: Readonly<Record<string, LegendOverride>>;
  /** `stack`: the canvas node and the panel. `rows`: the viewer's overlay. */
  layout?: "stack" | "rows";
  interaction?: LegendEntryInteraction;
}

/** What the legend says: shared by the canvas node, the panel's preview and the viewer overlay. */
export function LegendContent({
  legend,
  overrides,
  layout = "stack",
  interaction,
}: LegendContentProps) {
  const { t } = useTranslation();
  const nameOf = useLegendEntryName();
  if (isLegendEmpty(legend)) {
    return <p className="text-xs text-muted-foreground">{t("legend.empty")}</p>;
  }
  const rows = layout === "rows";
  const listClass = rows ? "flex flex-wrap items-center gap-x-4 gap-y-1.5" : "space-y-1";
  const heading = (label: string) =>
    rows ? null : <h4 className="mb-1 font-semibold text-muted-foreground">{label}</h4>;

  return (
    <div className={cn("text-xs text-foreground", rows ? "space-y-2" : "space-y-2.5")}>
      {legend.communication.length > 0 && (
        <section aria-label={t("legend.communication")}>
          {heading(t("legend.communication"))}
          <ul className={listClass}>
            {legend.communication.map((entry) => {
              const name = nameOf(entry, overrides?.[entry.key]);
              const title = entry.technologies.length > 0 ? entry.technologies.join(", ") : name;
              const body = (
                <>
                  <EdgeSampleLine sample={entry.sample} />
                  <span className="truncate">{name}</span>
                </>
              );
              if (!interaction) {
                return (
                  <li
                    key={entry.key}
                    className="flex min-w-0 items-center gap-2"
                    title={title}
                    data-testid="legend-entry"
                  >
                    {body}
                  </li>
                );
              }
              const pinned = interaction.pinnedKey === entry.key;
              const active = interaction.activeKey === entry.key;
              return (
                <li key={entry.key} className="min-w-0">
                  <button
                    type="button"
                    title={title}
                    data-testid="legend-entry"
                    aria-pressed={pinned}
                    disabled={interaction.disabled}
                    onMouseEnter={() => interaction.onHover(entry.key)}
                    onMouseLeave={() => interaction.onHover(null)}
                    onFocus={() => interaction.onHover(entry.key)}
                    onBlur={() => interaction.onHover(null)}
                    onClick={() => interaction.onToggle(entry.key)}
                    className={cn(
                      "flex min-w-0 items-center gap-2 rounded px-1 py-0.5 text-left transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      "disabled:cursor-default enabled:hover:bg-surface-hover",
                      (active || pinned) && "bg-surface-hover",
                      pinned && "font-medium",
                    )}
                  >
                    {body}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {(legend.boundaryTypes.length > 0 || legend.domains.length > 0) && rows && (
        <div className="border-t border-border/60" aria-hidden />
      )}
      {legend.boundaryTypes.length > 0 && (
        <section aria-label={t("legend.boundaryTypes")}>
          {heading(t("legend.boundaryTypes"))}
          <ul className={listClass}>
            {legend.boundaryTypes.map(({ type, borderStyle }) => (
              <li key={type} className="flex items-center gap-2">
                <span
                  aria-hidden
                  className="h-4 w-7 shrink-0 rounded-sm"
                  style={{ border: `2px ${borderStyle} ${SWATCH_NEUTRAL}` }}
                />
                {t(`boundary.types.${type}`)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {legend.domains.length > 0 && (
        <section aria-label={t("legend.domains")}>
          {heading(t("legend.domains"))}
          <ul className={listClass}>
            {legend.domains.map(({ name, color }) => (
              <li key={name} className="flex items-center gap-2">
                <span
                  aria-hidden
                  className="h-4 w-7 shrink-0 rounded-sm"
                  style={{ backgroundColor: color, opacity: 0.85 }}
                />
                {name}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** The generated legend, drawn on the editor's canvas when the diagram asks for it. */
function LegendNodeImpl({ data }: { data: LegendNodeData }) {
  const { t } = useTranslation();
  return (
    <div
      className="pointer-events-none min-w-44 rounded-lg border border-border bg-card/95 p-3 shadow-sm"
      data-testid="diagram-legend"
    >
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {t("legend.title")}
      </h3>
      <LegendContent legend={data.legend} overrides={data.overrides} />
    </div>
  );
}

export const LegendNode = memo(LegendNodeImpl);
