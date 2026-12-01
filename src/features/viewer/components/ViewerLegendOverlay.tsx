import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ListTree, X } from "lucide-react";
import type { LegendOverride } from "@/features/diagram/model";
import type { LegendModel } from "@/features/diagram/utils/legend";
import { LegendContent } from "@/features/canvas/nodes/LegendNode";
import { kvGetItem, kvSetItem } from "@/infrastructure/persistence/kvStorage";

/** Where the viewer is shown: a shared link starts the legend open, an embed collapsed. */
export type LegendSurface = "share" | "embed";
/** What an embed host may impose: `off` removes the legend, the others set its state. */
export type LegendHostMode = "open" | "collapsed" | "off";

const storageKey = (surface: LegendSurface) => `structura.viewer.legend.${surface}`;

/** The reader's remembered choice, or null when there is none or storage is unavailable. */
function readCollapsed(surface: LegendSurface): boolean | null {
  const value = kvGetItem(storageKey(surface));
  return value === "collapsed" ? true : value === "open" ? false : null;
}

/** Private mode or blocked storage: the choice then lasts for this session only. */
function writeCollapsed(surface: LegendSurface, collapsed: boolean): void {
  kvSetItem(storageKey(surface), collapsed ? "collapsed" : "open");
}

interface ViewerLegendOverlayProps {
  /** The visible legend (hidden entries left out). */
  legend: LegendModel;
  overrides?: Readonly<Record<string, LegendOverride>>;
  surface: LegendSurface;
  /** The host's `open` / `collapsed`; it wins over the reader's remembered choice. */
  hostMode?: Exclude<LegendHostMode, "off">;
  /** Left offset, for the reading rail. */
  offsetLeft?: number;
  activeKey: string | null;
  pinnedKey: string | null;
  highlightDisabled: boolean;
  onHover: (key: string | null) => void;
  onToggle: (key: string) => void;
}

/**
 * The legend of a shared diagram, fixed to the screen at the top left: readable at any zoom,
 * collapsible to one button. Its entries highlight their edges on hover, focus and click.
 */
export function ViewerLegendOverlay({
  legend,
  overrides,
  surface,
  hostMode,
  offsetLeft = 0,
  activeKey,
  pinnedKey,
  highlightDisabled,
  onHover,
  onToggle,
}: ViewerLegendOverlayProps) {
  const { t } = useTranslation();
  const [readerCollapsed, setReaderCollapsed] = useState<boolean>(() =>
    hostMode ? hostMode === "collapsed" : (readCollapsed(surface) ?? surface === "embed"),
  );
  const [hostApplied, setHostApplied] = useState(hostMode);
  // A new host mode is applied once; the reader may still change it afterwards.
  if (hostMode !== hostApplied) {
    setHostApplied(hostMode);
    if (hostMode) setReaderCollapsed(hostMode === "collapsed");
  }
  const collapsed = readerCollapsed;
  const setCollapsed = useCallback(
    (next: boolean) => {
      setReaderCollapsed(next);
      writeCollapsed(surface, next);
      if (next) onHover(null);
    },
    [surface, onHover],
  );

  // Never wider than what is left of the canvas beside the rail, nor than a comfortable line.
  const style = {
    left: 12 + offsetLeft,
    top: 12,
    maxWidth: `min(48rem, calc(100% - ${offsetLeft + 24}px))`,
  };

  if (collapsed) {
    return (
      <button
        type="button"
        data-testid="viewer-legend-toggle"
        aria-expanded={false}
        onClick={() => setCollapsed(false)}
        className="absolute z-10 flex items-center gap-1.5 rounded-lg border border-border bg-card/95 px-2.5 py-1.5 text-xs text-muted-foreground shadow-md backdrop-blur-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={style}
      >
        <ListTree className="h-3.5 w-3.5" />
        {t("legend.open")}
      </button>
    );
  }

  return (
    <aside
      data-testid="viewer-legend"
      aria-label={t("legend.title")}
      className="absolute z-10 rounded-xl border border-border bg-card/95 py-2.5 pl-3 pr-9 shadow-lg backdrop-blur-sm"
      style={style}
    >
      <button
        type="button"
        aria-expanded
        aria-label={t("legend.collapse")}
        title={t("legend.collapse")}
        onClick={() => setCollapsed(true)}
        className="absolute right-1.5 top-1.5 rounded p-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="h-3.5 w-3.5" />
      </button>
      <LegendContent
        legend={legend}
        overrides={overrides}
        layout="rows"
        interaction={{
          activeKey,
          pinnedKey,
          disabled: highlightDisabled,
          onHover,
          onToggle,
        }}
      />
    </aside>
  );
}
