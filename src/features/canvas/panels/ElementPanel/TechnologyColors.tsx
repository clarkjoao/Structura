import { usePanelActions, usePanelConnections } from "./panelSource";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Ban, Check, Palette } from "lucide-react";
import {
  isHexColor,
  planTechnologyColors,
  TECHNOLOGY_PALETTE,
  technologyColorRows,
  technologyColorsRepeat,
  type TechnologyColorRow,
} from "@/features/diagram/utils/technology-colors";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** The swatch a row shows: its colour, a split for mixed, a slashed circle for none. */
function Swatch({ color }: { color: TechnologyColorRow["color"] }) {
  if (color === "mixed") {
    return (
      <span
        aria-hidden
        className="h-4 w-4 shrink-0 rounded-full border border-border"
        style={{ background: `conic-gradient(${TECHNOLOGY_PALETTE.slice(0, 4).join(",")})` }}
      />
    );
  }
  if (!color) {
    return (
      <span
        aria-hidden
        className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/60"
      />
    );
  }
  return (
    <span
      aria-hidden
      className="h-4 w-4 shrink-0 rounded-full border border-border"
      style={{ backgroundColor: color }}
    />
  );
}

/**
 * A free colour. React's `onChange` fires on every move inside the system picker; the colour is
 * written once, on the native `change` that closes it, so a pick is one undo step.
 */
function CustomColorInput({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: string;
  onCommit: (color: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    const input = ref.current;
    if (!input) return;
    const commit = () => onCommitRef.current(input.value);
    input.addEventListener("change", commit);
    return () => input.removeEventListener("change", commit);
  }, []);
  return (
    <input
      ref={ref}
      type="color"
      aria-label={label}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      className="h-6 w-10 cursor-pointer rounded border border-border bg-transparent"
    />
  );
}

/** One technology: its colour, chosen from the palette or freely, or none. */
function TechnologyColorRowItem({
  row,
  onChoose,
}: {
  row: TechnologyColorRow;
  onChoose: (color: string | null) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const current = row.color === "mixed" ? null : row.color;
  const choose = (color: string | null) => {
    onChoose(color);
    setOpen(false);
  };
  const stateLabel =
    row.color === "mixed"
      ? t("diagramPanel.technologyColorMixed")
      : row.color
        ? row.color
        : t("diagramPanel.technologyColorNone");

  return (
    <li className="flex items-center gap-2" data-testid="technology-color-row">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={t("diagramPanel.technologyColorChoose", { name: row.label })}
            className="flex min-w-0 flex-1 items-center gap-2 rounded px-1.5 py-1 text-left text-xs hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Swatch color={row.color} />
            <span className="truncate font-medium">{row.label}</span>
            <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
              {stateLabel} · {row.count}
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-56 space-y-2 p-2.5">
          <div
            role="group"
            aria-label={t("diagramPanel.technologyColorPalette")}
            className="grid grid-cols-8 gap-1.5"
          >
            {TECHNOLOGY_PALETTE.map((color) => {
              const selected = current === color;
              return (
                <button
                  key={color}
                  type="button"
                  aria-label={color}
                  aria-pressed={selected}
                  onClick={() => choose(color)}
                  className={cn(
                    "flex h-5 w-5 items-center justify-center rounded-full border transition-transform hover:scale-110",
                    selected ? "border-foreground" : "border-transparent",
                  )}
                  style={{ backgroundColor: color }}
                >
                  {selected && <Check className="h-3 w-3 text-white" />}
                </button>
              );
            })}
          </div>
          <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            {t("diagramPanel.technologyColorCustom")}
            <CustomColorInput
              label={t("diagramPanel.technologyColorCustomFor", { name: row.label })}
              value={current && isHexColor(current) ? current : TECHNOLOGY_PALETTE[0]!}
              onCommit={onChoose}
            />
          </label>
          <button
            type="button"
            onClick={() => choose(null)}
            disabled={row.color === null}
            className="flex w-full items-center gap-1.5 rounded border-t border-border px-1 pt-2 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            <Ban className="h-3 w-3" />
            {t("diagramPanel.technologyColorClear")}
          </button>
        </PopoverContent>
      </Popover>
    </li>
  );
}

/**
 * The diagram's technologies and their colours. The author picks a colour per technology (from
 * the palette or any colour), takes it away, or fills in the ones still without a colour at once.
 * Every choice writes the connections' own colour, so the legend stays what the canvas draws.
 */
export function TechnologyColors() {
  const { t } = useTranslation();
  const { setTechnologyColor, colorConnectionsByTechnology } = usePanelActions();
  const connections = usePanelConnections();
  const rows = useMemo(() => technologyColorRows(Object.values(connections)), [connections]);
  const plan = useMemo(() => planTechnologyColors(Object.values(connections)), [connections]);
  const toColor = Object.keys(plan.assignments).length;
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="space-y-2 rounded-md border border-border bg-secondary/40 px-3 py-2.5">
      <h4 className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <Palette className="h-3.5 w-3.5" />
        {t("diagramPanel.technologyColors")}
      </h4>
      {rows.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">
          {t("diagramPanel.technologyColorsEmpty")}
        </p>
      ) : (
        <ul className="space-y-0.5" aria-label={t("diagramPanel.technologyColors")}>
          {rows.map((row) => (
            <TechnologyColorRowItem
              key={row.key}
              row={row}
              onChoose={(color) => setTechnologyColor(row.key, color)}
            />
          ))}
        </ul>
      )}

      {confirming && toColor > 0 ? (
        <div className="space-y-2" role="group" aria-label={t("diagramPanel.colorByTechnology")}>
          <p className="text-xs">
            {t("diagramPanel.colorByTechnologyConfirm", {
              count: toColor,
              technologies: plan.technologyCount,
            })}
          </p>
          {technologyColorsRepeat(plan) && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400" role="note">
              {t("diagramPanel.colorByTechnologyRepeat")}
            </p>
          )}
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => {
                colorConnectionsByTechnology();
                setConfirming(false);
              }}
            >
              {t("diagramPanel.colorByTechnologyApply")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        rows.length > 0 && (
          <>
            <Button
              size="sm"
              variant="outline"
              className="w-full justify-start gap-2"
              disabled={toColor === 0}
              onClick={() => setConfirming(true)}
            >
              {t("diagramPanel.colorByTechnology")}
            </Button>
            <p className="text-[11px] text-muted-foreground">
              {toColor === 0
                ? t("diagramPanel.colorByTechnologyNothing")
                : t("diagramPanel.colorByTechnologyHint")}
            </p>
          </>
        )
      )}
    </div>
  );
}
