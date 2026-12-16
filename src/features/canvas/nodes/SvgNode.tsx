import { memo, useMemo } from "react";
import { Handle, NodeResizer, type Node, type NodeProps } from "@xyflow/react";
import { useTranslation } from "react-i18next";
import { useIsNodeHandleHighlighted } from "../contexts/highlightMembership";
import { CompareVersionBadges, VersionElementBadge } from "./VersionElementBadge";
import { usePresenceHighlight } from "@/features/canvas/contexts/PresenceHighlightContext";
import { safeSvgMarkup } from "../utils/svg.render";
import { svgHasArtwork } from "../utils/svg.utils";
import { useHandleSides } from "../contexts/ReadingDirectionContext";

export type SvgNodeData = {
  elementId: string;
  name: string;
  svgContent: string;
  /** False = artwork only; true/undefined = card chrome. */
  showBorder?: boolean;
  customColor?: string;
  isSelected: boolean;
  isHighlighted?: boolean;
  versionBadge?: { name: string; color: string };
  compareBadges?: {
    a: { name: string; color: string };
    b: { name: string; color: string };
  };
};

const SVG_ACCENT_DEFAULT = "#f97316";

const SvgNode = memo(({ data: d, selected }: NodeProps<Node<SvgNodeData>>) => {
  const { t } = useTranslation();
  const sides = useHandleSides();
  const isHandleHighlighted = useIsNodeHandleHighlighted(d.elementId);
  const isSelected = selected || d.isSelected;
  const isHighlighted = (d.isHighlighted ?? false) || isHandleHighlighted;
  const isActive = isSelected || isHighlighted;
  const collabHighlight = usePresenceHighlight(d.elementId);
  const showBorder = d.showBorder !== false;
  const accentColor = d.customColor || SVG_ACCENT_DEFAULT;
  const hasArt = useMemo(() => svgHasArtwork(d.svgContent), [d.svgContent]);

  return (
    <>
      <NodeResizer
        minWidth={120}
        minHeight={120}
        isVisible={isSelected}
        lineClassName="!border-transparent"
        handleClassName="!w-2 !h-2 !bg-foreground/40 !border-background !rounded-sm"
      />

      <Handle
        id="target-0"
        type="target"
        position={sides.input}
        className="!w-2.5 !h-2.5 !border-2 !border-background !bg-muted-foreground"
      />
      <Handle
        id="source-0"
        type="source"
        position={sides.output}
        className="!w-2.5 !h-2.5 !border-2 !border-background !bg-muted-foreground"
      />

      {showBorder ? (
        <div
          aria-label={t("svgNode.aria", { name: d.name })}
          className={`group relative w-full h-full rounded-lg bg-card border border-border border-l-[3px] transition-shadow duration-200 flex flex-col overflow-hidden ${
            isActive
              ? "ring-2 ring-primary shadow-[0_0_0_2px_rgba(59,130,246,0.4)] brightness-110"
              : "opacity-90"
          }`}
          style={{ borderLeftColor: accentColor }}
        >
          {collabHighlight && (
            <div
              className="absolute inset-0 pointer-events-none rounded-lg z-10"
              style={{ boxShadow: `inset 0 0 0 2px ${collabHighlight.color}` }}
            />
          )}
          {d.compareBadges && <CompareVersionBadges a={d.compareBadges.a} b={d.compareBadges.b} />}
          {!d.compareBadges && d.versionBadge && (
            <VersionElementBadge name={d.versionBadge.name} color={d.versionBadge.color} />
          )}

          <div className="px-3 pt-2.5 pb-1 shrink-0 flex items-center gap-2">
            {d.customColor && (
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: d.customColor }}
              />
            )}
            <span className="text-sm font-bold text-foreground leading-tight truncate block min-w-0">
              {d.name || t("svgNode.defaultName")}
            </span>
          </div>

          {hasArt ? (
            <div
              className="flex-1 flex items-center justify-center px-3 pb-2.5 min-h-0 overflow-hidden [&>svg]:max-w-full [&>svg]:max-h-full [&>svg]:w-auto [&>svg]:h-auto"
              style={{ pointerEvents: "none" }}
              dangerouslySetInnerHTML={{ __html: safeSvgMarkup(d.svgContent) }}
            />
          ) : (
            // No artwork yet: say where it comes from instead of drawing an empty card.
            <div className="mx-3 mb-2.5 flex flex-1 items-center justify-center rounded-md border border-dashed border-border px-3 text-center text-[11px] text-muted-foreground">
              {t("svgNode.emptyHint")}
            </div>
          )}
        </div>
      ) : (
        <div
          aria-label={t("svgNode.aria", { name: d.name })}
          className={`relative w-full h-full overflow-hidden ${
            isActive ? "ring-2 ring-primary rounded-sm" : ""
          }`}
          style={d.customColor ? { boxShadow: `inset 0 0 0 2px ${d.customColor}` } : undefined}
        >
          {collabHighlight && (
            <div
              className="absolute inset-0 pointer-events-none z-10"
              style={{ boxShadow: `inset 0 0 0 2px ${collabHighlight.color}` }}
            />
          )}
          {d.compareBadges && <CompareVersionBadges a={d.compareBadges.a} b={d.compareBadges.b} />}
          {!d.compareBadges && d.versionBadge && (
            <VersionElementBadge name={d.versionBadge.name} color={d.versionBadge.color} />
          )}
          <div
            className="w-full h-full flex items-center justify-center [&>svg]:max-w-full [&>svg]:max-h-full [&>svg]:w-full [&>svg]:h-full"
            style={{ pointerEvents: "none" }}
            dangerouslySetInnerHTML={{ __html: safeSvgMarkup(d.svgContent) }}
          />
        </div>
      )}
    </>
  );
});

SvgNode.displayName = "SvgNode";

export default SvgNode;
