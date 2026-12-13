import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowRight, ChevronDown, Loader2, RotateCcw, Wand2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { DiagramDirection } from "@/features/diagram/model/diagram.types";
import {
  LAYOUT_DENSITIES,
  LAYOUT_GAP_MAX,
  LAYOUT_GAP_MIN,
  keepsManualRoutes,
  normalizeLayoutSettings,
  REF_FORWARD_COLUMNS,
  REF_MIN_KEEP_MAX,
  REF_MIN_KEEP_MIN,
  REF_NEIGHBOR_COLUMNS_MAX,
  REF_NEIGHBOR_COLUMNS_MIN,
  REFERENCE_MODES,
  referenceRules,
  type DiagramLayoutSettings,
  type LayoutDensity,
  type ReferenceMode,
} from "@/features/diagram/model/layout-settings";
import { effectiveLayoutGaps } from "../layout/layoutEngine";
import { SESSION_ARRANGE_MAX_ELEMENTS } from "../layout/sessionArrangeGuard";
import { Kbd } from "./Kbd";
import { arrangeShortcutLabel } from "./shortcutLabels";

export interface ArrangeControlProps {
  /** The diagram's stored layout settings. */
  settings: DiagramLayoutSettings | undefined;
  /** Whether the diagram has edge labels, which picks the tuned between-layer gap. */
  labelled: boolean;
  /** An arrangement is being computed. */
  running: boolean;
  /** Arranges with the diagram's stored settings. */
  onArrange: () => void;
  /** Redraws every route too, the hand-drawn ones included ("Rearrange everything"). */
  onRearrangeAll: () => void;
  /** Redraws the selected edges, or all of them, without moving an element. */
  onRerouteEdges: () => void;
  /** Arranges only the selected elements and holds the rest still. */
  onArrangeSelection: () => void;
  /** How many elements are selected: the entry needs two. */
  selectionCount: number;
  /** Arranges with `settings` and stores them, as one undo step. */
  onSettingsChange: (settings: DiagramLayoutSettings) => void;
  /** Stores `settings` without arranging, as one undo step — switching the mode. */
  onSettingsSave: (settings: DiagramLayoutSettings) => void;
  /** The diagram's reading direction (ADR-0013). */
  direction: DiagramDirection;
  /** Re-arranges the whole diagram along `direction` and stores it, as one undo step. */
  onDirectionChange: (direction: DiagramDirection) => void;
  /**
   * Why the direction cannot be switched right now, as an i18n key — a live
   * session does not carry it yet — or `null` when it can.
   */
  directionLockedReasonKey: string | null;
  /**
   * Why arranging the whole diagram is off right now, as an i18n key — a live
   * session with a large diagram — or `null` when it is on. Locks the Arrange
   * button and every setting that would re-arrange.
   */
  arrangeLockedReasonKey: string | null;
  /**
   * Whether the Manual/Automatic choice is offered. False on a diagram whose kind arranges it
   * after every edit (ADR-0014): there is no manual mode to choose, and its arrangement draws no
   * references, so their settings are not offered either. Absent means offered.
   */
  modeChoice?: boolean;
  onOpenChange?: (open: boolean) => void;
  buttonClassName: string;
}

const DENSITY_LABEL_KEY: Record<LayoutDensity, string> = {
  compact: "canvasToolbar.arrange.densityCompact",
  normal: "canvasToolbar.arrange.densityNormal",
  spacious: "canvasToolbar.arrange.densitySpacious",
};

const REFERENCE_LABEL_KEY: Record<ReferenceMode, string> = {
  rules: "canvasToolbar.arrange.referencesRules",
  auto: "canvasToolbar.arrange.referencesAuto",
  off: "canvasToolbar.arrange.referencesOff",
};

/**
 * The reference modes the menu offers. `auto` (tried hub by hub, kept only where it reads better)
 * is no longer offered; a diagram that already uses it still shows it, so it can be left.
 */
const OFFERED_REFERENCE_MODES: readonly ReferenceMode[] = REFERENCE_MODES.filter(
  (mode) => mode !== "auto",
);

const REFERENCE_HINT_KEY: Record<ReferenceMode, string> = {
  rules: "canvasToolbar.arrange.referencesRulesHint",
  auto: "canvasToolbar.arrange.referencesAutoHint",
  off: "canvasToolbar.arrange.referencesOffHint",
};

/** The menu's sliders: each re-arranges once it rests. */
type SliderKey = "layerGap" | "nodeGap" | "refNeighborColumns" | "refMinKeep";

const DIRECTIONS = [
  { value: "LR", labelKey: "canvasToolbar.arrange.directionHorizontal", Icon: ArrowRight },
  { value: "TB", labelKey: "canvasToolbar.arrange.directionVertical", Icon: ArrowDown },
] as const satisfies ReadonlyArray<{ value: DiagramDirection; labelKey: string; Icon: unknown }>;

/** From 40 in steps of 4 the gap sliders reach the 308 maximum exactly. */
const GAP_RANGE = { min: LAYOUT_GAP_MIN, max: LAYOUT_GAP_MAX, step: 4 };
const px = (value: number) => `${value}px`;

/** How long a slider rests before it re-arranges: one run per gesture, not per tick. */
export const ARRANGE_SLIDER_DEBOUNCE_MS = 250;

const SECTION_TITLE_CLASS =
  "mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";

/**
 * The bottom toolbar's Arrange split button: the main half arranges the
 * diagram, the chevron opens how it is arranged.
 *
 * A change in the menu re-arranges at once — the setting is only written by the
 * run it shaped, so it and the arrangement are one undo step. While a run is in
 * flight the latest request waits and runs next (the last click wins); the menu
 * shows that request meanwhile, so the choice does not seem to bounce back.
 */
export function ArrangeControl({
  settings,
  labelled,
  running,
  onArrange,
  onRearrangeAll,
  onRerouteEdges,
  onArrangeSelection,
  selectionCount,
  onSettingsChange,
  onSettingsSave,
  direction,
  onDirectionChange,
  directionLockedReasonKey,
  arrangeLockedReasonKey,
  modeChoice = true,
  onOpenChange,
  buttonClassName,
}: ArrangeControlProps) {
  const { t } = useTranslation();
  const [pending, setPending] = useState<DiagramLayoutSettings | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(
    () =>
      settings?.layerGap !== undefined ||
      settings?.nodeGap !== undefined ||
      referenceRules(settings).mode !== "rules",
  );
  const queued = useRef<DiagramLayoutSettings | null>(null);
  const sliderTimer = useRef<ReturnType<typeof setTimeout>>();

  const shown = pending ?? settings ?? {};
  const density = shown.density ?? "normal";
  const automatic = modeChoice && shown.mode === "automatic";
  const gaps = effectiveLayoutGaps(shown, labelled);
  const refs = referenceRules(shown);
  const keepManual = keepsManualRoutes(shown);
  const offeredReferenceModes = OFFERED_REFERENCE_MODES.includes(refs.mode)
    ? OFFERED_REFERENCE_MODES
    : REFERENCE_MODES;
  const sliderValues: Record<SliderKey, number> = {
    layerGap: gaps.layerGap,
    nodeGap: gaps.nodeGap,
    refNeighborColumns: refs.neighborColumns,
    refMinKeep: refs.minKeep,
  };
  const [drafts, setDrafts] = useState<Partial<Record<SliderKey, number>>>({});

  const request = (next: DiagramLayoutSettings) => {
    setPending(next);
    if (running) queued.current = next;
    else onSettingsChange(next);
  };

  // A run finished: send what waited, or let the stored settings show again.
  useEffect(() => {
    if (running) return;
    const next = queued.current;
    if (next) {
      queued.current = null;
      onSettingsChange(next);
    } else {
      setPending(null);
    }
  }, [running, onSettingsChange]);

  useEffect(() => () => clearTimeout(sliderTimer.current), []);

  const changeSlider = (key: SliderKey, value: number) => {
    setDrafts((current) => ({ ...current, [key]: value }));
    clearTimeout(sliderTimer.current);
    sliderTimer.current = setTimeout(() => {
      setDrafts({});
      request({ ...shown, [key]: value });
    }, ARRANGE_SLIDER_DEBOUNCE_MS);
  };

  const hasGapOverride = shown.layerGap !== undefined || shown.nodeGap !== undefined;
  const isDefault = normalizeLayoutSettings(shown) === undefined;

  /** Only the gaps go: the mode, density and references stay as they are. */
  const resetGaps = () => {
    const { layerGap: _layerGap, nodeGap: _nodeGap, ...rest } = shown;
    request(rest);
  };

  /**
   * Switching the mode moves nothing in either direction: automatic places what
   * the author adds from now on, it does not re-shuffle what is already there.
   */
  const changeMode = (mode: "manual" | "automatic") => {
    queued.current = null;
    setPending(null);
    onSettingsSave({ ...shown, mode });
  };

  /** Back to the default arrangement: manual, normal spacing, references by rules. */
  const resetToDefaults = () => {
    clearTimeout(sliderTimer.current);
    setDrafts({});
    request({});
  };
  const shortcut = arrangeShortcutLabel();
  const arrangeLocked = arrangeLockedReasonKey !== null;
  const arrangeTitle = arrangeLocked
    ? t(arrangeLockedReasonKey, { max: SESSION_ARRANGE_MAX_ELEMENTS })
    : t("canvasToolbar.arrange.withShortcut", { shortcut });

  const renderSlider = (
    key: SliderKey,
    labelKey: string,
    range: { min: number; max: number; step: number },
    format: (value: number) => string,
  ) => {
    const value = drafts[key] ?? sliderValues[key];
    const id = `arrange-${key}`;
    return (
      <div className="flex flex-col gap-1">
        <label
          htmlFor={id}
          className="flex items-center justify-between text-xs font-medium text-foreground"
        >
          {t(labelKey)}
          <span className="font-mono text-[11px] text-muted-foreground">{format(value)}</span>
        </label>
        <input
          id={id}
          type="range"
          min={range.min}
          max={range.max}
          step={range.step}
          value={value}
          disabled={arrangeLocked}
          onChange={(event) => changeSlider(key, Number(event.target.value))}
          className="h-1.5 w-full cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
        />
      </div>
    );
  };

  return (
    <div className="flex items-center">
      <button
        type="button"
        title={arrangeTitle}
        aria-label={arrangeTitle}
        aria-keyshortcuts="Meta+Shift+L Control+Shift+L"
        aria-busy={running}
        disabled={running || arrangeLocked}
        onClick={onArrange}
        className={cn(buttonClassName, "rounded-r-none text-foreground")}
      >
        {running ? (
          <Loader2 aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" />
        ) : (
          <Wand2 aria-hidden className="h-4 w-4" />
        )}
        {t("canvasToolbar.arrange.label")}
        {automatic && (
          <span className="rounded bg-primary/15 px-1 text-[10px] font-medium text-primary">
            {t("canvasToolbar.arrange.autoBadge")}
          </span>
        )}
      </button>
      <Popover onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            title={t("canvasToolbar.arrange.optionsAria")}
            aria-label={t("canvasToolbar.arrange.optionsAria")}
            className={cn(buttonClassName, "rounded-l-none px-1")}
          >
            <ChevronDown aria-hidden className="h-3 w-3" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="center"
          sideOffset={10}
          aria-label={t("canvasToolbar.arrange.title")}
          // The Advanced section is tall: on a short window the menu scrolls instead of clipping.
          className="max-h-[var(--radix-popover-content-available-height)] w-72 overflow-y-auto p-3"
        >
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-semibold text-foreground">
              {t("canvasToolbar.arrange.title")}
            </p>
            {running ? (
              <span className="text-[11px] text-muted-foreground" role="status">
                {t("canvasToolbar.arrange.running")}
              </span>
            ) : (
              <Kbd>{shortcut}</Kbd>
            )}
          </div>

          {modeChoice && (
            <>
              <p className={SECTION_TITLE_CLASS}>{t("canvasToolbar.arrange.mode")}</p>
              <div
                role="radiogroup"
                aria-label={t("canvasToolbar.arrange.mode")}
                className="mb-3 grid grid-cols-2 gap-1"
              >
                {(["manual", "automatic"] as const).map((mode) => {
                  const checked = (mode === "automatic") === automatic;
                  const labelKey =
                    mode === "automatic"
                      ? "canvasToolbar.arrange.modeAutomatic"
                      : "canvasToolbar.arrange.modeManual";
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      onClick={() => {
                        if (!checked) changeMode(mode);
                      }}
                      className={cn(
                        "rounded-md border px-2 py-1.5 text-xs font-medium transition-colors",
                        checked
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {t(labelKey)}
                    </button>
                  );
                })}
              </div>
              <p className="-mt-2 mb-3 text-[11px] text-muted-foreground">
                {t(
                  automatic
                    ? "canvasToolbar.arrange.modeAutomaticHint"
                    : "canvasToolbar.arrange.modeManualHint",
                )}
              </p>
            </>
          )}

          <p className={SECTION_TITLE_CLASS}>{t("canvasToolbar.arrange.direction")}</p>
          <div
            role="radiogroup"
            aria-label={t("canvasToolbar.arrange.direction")}
            className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
          >
            {DIRECTIONS.map(({ value, labelKey, Icon }) => {
              const checked = direction === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  disabled={running || (!checked && directionLockedReasonKey !== null)}
                  onClick={() => {
                    if (!checked) onDirectionChange(value);
                  }}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                    checked
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon aria-hidden className="h-3.5 w-3.5" />
                  {t(labelKey)}
                </button>
              );
            })}
          </div>
          <p className="mb-3 mt-1.5 text-[11px] text-muted-foreground">
            {t(directionLockedReasonKey ?? "canvasToolbar.arrange.directionHint")}
          </p>

          <p className={SECTION_TITLE_CLASS}>{t("canvasToolbar.arrange.density")}</p>
          <div
            role="radiogroup"
            aria-label={t("canvasToolbar.arrange.density")}
            className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1"
          >
            {LAYOUT_DENSITIES.map((option) => {
              const checked = density === option;
              return (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  disabled={!checked && arrangeLocked}
                  onClick={() => {
                    if (!checked) request({ ...shown, density: option });
                  }}
                  className={cn(
                    "rounded-md px-2 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                    checked
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t(DENSITY_LABEL_KEY[option])}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            {arrangeLocked
              ? t(arrangeLockedReasonKey, { max: SESSION_ARRANGE_MAX_ELEMENTS })
              : t("canvasToolbar.arrange.densityHint")}
          </p>

          {/* A kind's own arrangement does not place by columns (ADR-0014): nothing to align. */}
          {modeChoice && (
            <div className="mt-3">
              <p className={SECTION_TITLE_CLASS}>{t("canvasToolbar.arrange.columnAlign")}</p>
              <div
                role="radiogroup"
                aria-label={t("canvasToolbar.arrange.columnAlign")}
                className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
              >
                {(["left", "right"] as const).map((option) => {
                  const checked = (shown.columnAlign ?? "left") === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      disabled={!checked && arrangeLocked}
                      onClick={() => {
                        if (!checked) request({ ...shown, columnAlign: option });
                      }}
                      className={cn(
                        "rounded-md px-2 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                        checked
                          ? "bg-card text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {t(`canvasToolbar.arrange.columnAlign_${option}`)}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                {t("canvasToolbar.arrange.columnAlignHint")}
              </p>
            </div>
          )}

          <div className="mt-3 border-t border-border pt-3">
            <label className="flex items-start gap-2 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                checked={keepManual}
                onChange={(event) =>
                  onSettingsSave({ ...shown, keepManualRoutes: event.target.checked })
                }
                className="mt-0.5 accent-primary"
              />
              <span>
                {t("canvasToolbar.arrange.keepManualRoutes")}
                <span className="block text-[11px] font-normal text-muted-foreground">
                  {t("canvasToolbar.arrange.keepManualRoutesHint")}
                </span>
              </span>
            </label>
            <button
              type="button"
              disabled={running || arrangeLocked}
              onClick={onRearrangeAll}
              className="mt-2 self-start text-[11px] text-primary hover:underline disabled:pointer-events-none disabled:text-muted-foreground"
            >
              {t("canvasToolbar.arrange.rearrangeAll")}
            </button>
            <button
              type="button"
              disabled={running}
              onClick={onRerouteEdges}
              title={t("canvasToolbar.arrange.rerouteEdgesHint")}
              className="ml-3 mt-2 self-start text-[11px] text-primary hover:underline disabled:pointer-events-none disabled:text-muted-foreground"
            >
              {t("canvasToolbar.arrange.rerouteEdges")}
            </button>
            <button
              type="button"
              disabled={running || arrangeLocked || selectionCount < 2}
              onClick={onArrangeSelection}
              title={t("canvasToolbar.arrange.arrangeSelectionHint")}
              className="mt-2 self-start text-[11px] text-primary hover:underline disabled:pointer-events-none disabled:text-muted-foreground"
            >
              {t("canvasToolbar.arrange.arrangeSelection", { count: selectionCount })}
            </button>
            <p className="mt-2 text-[11px] text-muted-foreground">
              {t("canvasToolbar.arrange.lockedStay")}
            </p>
          </div>

          <div className="mt-3 border-t border-border pt-2">
            <button
              type="button"
              aria-expanded={showAdvanced}
              onClick={() => setShowAdvanced((open) => !open)}
              className="flex w-full items-center justify-between text-xs font-medium text-foreground"
            >
              {t("canvasToolbar.arrange.advanced")}
              <ChevronDown
                aria-hidden
                className={cn("h-3 w-3 transition-transform", showAdvanced && "rotate-180")}
              />
            </button>
            {showAdvanced && (
              <div className="mt-2 flex flex-col gap-3">
                {renderSlider("layerGap", "canvasToolbar.arrange.layerGap", GAP_RANGE, px)}
                {renderSlider("nodeGap", "canvasToolbar.arrange.nodeGap", GAP_RANGE, px)}
                <button
                  type="button"
                  disabled={!hasGapOverride || arrangeLocked}
                  onClick={resetGaps}
                  className="self-start text-[11px] text-primary hover:underline disabled:pointer-events-none disabled:text-muted-foreground"
                >
                  {t("canvasToolbar.arrange.resetGaps")}
                </button>

                {/* A kind's own arrangement never draws references (ADR-0014): nothing to set. */}
                {modeChoice && (
                  <div>
                    <p className={SECTION_TITLE_CLASS}>{t("canvasToolbar.arrange.references")}</p>
                    <div
                      role="radiogroup"
                      aria-label={t("canvasToolbar.arrange.references")}
                      className={cn(
                        "grid gap-1 rounded-lg bg-muted p-1",
                        offeredReferenceModes.length === 3 ? "grid-cols-3" : "grid-cols-2",
                      )}
                    >
                      {offeredReferenceModes.map((mode) => {
                        const checked = refs.mode === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            role="radio"
                            aria-checked={checked}
                            disabled={!checked && arrangeLocked}
                            onClick={() => {
                              if (!checked) request({ ...shown, references: mode });
                            }}
                            className={cn(
                              "rounded-md px-2 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                              checked
                                ? "bg-card text-foreground shadow-sm"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {t(REFERENCE_LABEL_KEY[mode])}
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      {t(REFERENCE_HINT_KEY[refs.mode])}
                    </p>
                  </div>
                )}
                {modeChoice && refs.mode === "rules" && (
                  <>
                    {renderSlider(
                      "refNeighborColumns",
                      "canvasToolbar.arrange.refNeighborColumns",
                      { min: REF_NEIGHBOR_COLUMNS_MIN, max: REF_NEIGHBOR_COLUMNS_MAX, step: 1 },
                      (count) => t("canvasToolbar.arrange.refColumns", { count }),
                    )}
                    {renderSlider(
                      "refMinKeep",
                      "canvasToolbar.arrange.refMinKeep",
                      { min: REF_MIN_KEEP_MIN, max: REF_MIN_KEEP_MAX, step: 1 },
                      String,
                    )}
                    <label className="flex items-start gap-2 text-xs font-medium text-foreground">
                      <input
                        type="checkbox"
                        checked={refs.forward}
                        disabled={arrangeLocked}
                        onChange={(event) =>
                          request({ ...shown, refForward: event.target.checked })
                        }
                        className="mt-0.5 accent-primary disabled:cursor-not-allowed"
                      />
                      <span>
                        {t("canvasToolbar.arrange.refForward")}
                        <span className="block text-[11px] font-normal text-muted-foreground">
                          {t("canvasToolbar.arrange.refForwardHint", {
                            count: REF_FORWARD_COLUMNS,
                          })}
                        </span>
                      </span>
                    </label>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="mt-3 flex justify-end border-t border-border pt-2">
            <button
              type="button"
              disabled={isDefault || arrangeLocked}
              onClick={resetToDefaults}
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
            >
              <RotateCcw aria-hidden className="h-3.5 w-3.5" />
              {t("canvasToolbar.arrange.resetDefaults")}
            </button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
