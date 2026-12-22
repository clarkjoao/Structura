import { memo } from "react";
import { Handle, type Node, type NodeProps } from "@xyflow/react";
import { AlertTriangle, ArrowUpRight, ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";
import { usePresenceHighlight } from "@/features/canvas/contexts/PresenceHighlightContext";
import {
  isBrokenReference,
  type ExternalReferenceStatus,
} from "@/features/diagram/utils/external-reference";
import { useHandleSides } from "../contexts/ReadingDirectionContext";

export type ExternalElementNodeData = {
  elementId: string;
  name: string;
  referenceDiagramId?: string;
  /** Absent on a reader, which cannot see the workspace. */
  referenceStatus?: ExternalReferenceStatus;
  linkedElementId?: string;
  linkedElementName?: string;
  linkedDiagramName?: string;
  customColor?: string;
  isSelected: boolean;
  onOpenInCanvas?: () => void;
};

function colorWithOpacity(color: string, opacity: number): string {
  const alpha = Math.round(opacity * 255)
    .toString(16)
    .padStart(2, "0");

  const hslMatch = color.match(/^hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*\)$/i);
  if (hslMatch) {
    return `hsla(${hslMatch[1]}, ${hslMatch[2]}%, ${hslMatch[3]}%, ${opacity})`;
  }

  const hslMatchSpaces = color.match(/^hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\)$/i);
  if (hslMatchSpaces) {
    return `hsla(${hslMatchSpaces[1]}, ${hslMatchSpaces[2]}%, ${hslMatchSpaces[3]}%, ${opacity})`;
  }

  if (color.startsWith("#")) {
    const hex = color.slice(1);
    if (hex.length === 3) {
      return `rgba(${parseInt(hex[0] + hex[0], 16)}, ${parseInt(hex[1] + hex[1], 16)}, ${parseInt(hex[2] + hex[2], 16)}, ${opacity})`;
    }
    if (hex.length === 6) {
      return `rgba(${parseInt(hex.slice(0, 2), 16)}, ${parseInt(hex.slice(2, 4), 16)}, ${parseInt(hex.slice(4, 6), 16)}, ${opacity})`;
    }
  }

  const rgbMatch = color.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${opacity})`;
  }

  return color + alpha;
}

const handleClass =
  "!border-background transition-[width,height,background-color,box-shadow] duration-150 !w-2.5 !h-2.5 !bg-muted-foreground";

const ExternalElementNode = memo(
  ({ data: d, selected }: NodeProps<Node<ExternalElementNodeData>>) => {
    const isSelected = selected || d.isSelected;
    const sides = useHandleSides();
    const collabHighlight = usePresenceHighlight(d.elementId);
    const { t } = useTranslation();

    const displayName = d.linkedElementName || d.name || t("externalElement.nodeFallbackName");
    const diagramName = d.linkedDiagramName;

    const handleOpenNewTab = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!d.referenceDiagramId) return;
      const nodeParam = d.linkedElementId ? `?nodeId=${d.linkedElementId}` : "";
      window.open(`/model/${d.referenceDiagramId}${nodeParam}`, "_blank");
    };

    const handleOpenInCanvas = (e: React.MouseEvent) => {
      e.stopPropagation();
      d.onOpenInCanvas?.();
    };

    const broken = !!d.referenceStatus && isBrokenReference(d.referenceStatus);
    const hasLink = !!d.referenceDiagramId && d.referenceStatus !== "missing-diagram";
    const hasCustomColor = !!d.customColor;

    return (
      <div
        className={[
          "relative rounded-lg border-2 min-w-[200px] max-w-[260px] px-3 py-2.5 transition-shadow",
          broken && "!border-destructive !border-dashed",
          !hasCustomColor &&
            !isSelected &&
            "border-dashed border-muted-foreground/40 bg-muted/20 hover:border-muted-foreground/60",
          !hasCustomColor &&
            isSelected &&
            "border-dashed border-primary/70 shadow-[0_0_0_2px_hsl(var(--primary)/0.25)] bg-muted/20",
          hasCustomColor && "border-solid shadow-sm",
          isSelected && !hasCustomColor && "shadow-[0_0_0_2px_hsl(var(--primary)/0.25)]",
        ].join(" ")}
        style={
          hasCustomColor
            ? {
                backgroundColor: colorWithOpacity(d.customColor!, 0.2),
                borderColor: d.customColor,
                boxShadow: isSelected
                  ? `0 0 0 2px ${colorWithOpacity(d.customColor!, 0.25)}`
                  : undefined,
              }
            : undefined
        }
      >
        <Handle id="target-0" type="target" position={sides.input} className={handleClass} />
        <Handle id="source-0" type="source" position={sides.output} className={handleClass} />

        {collabHighlight && (
          <div
            className="absolute inset-0 pointer-events-none rounded-lg z-10"
            style={{ boxShadow: `inset 0 0 0 2px ${collabHighlight.color}` }}
          />
        )}

        <span className="absolute -top-2 left-2 bg-background px-1 text-[9px] font-semibold uppercase tracking-widest text-muted-foreground/70">
          {t("externalElement.nodeBadge")}
        </span>

        <div className="flex items-start gap-2">
          {broken ? (
            <AlertTriangle
              className="h-4 w-4 shrink-0 mt-0.5 text-destructive"
              aria-label={t("externalElement.brokenLabel")}
            />
          ) : (
            <ExternalLink className="h-4 w-4 shrink-0 mt-0.5 text-muted-foreground" />
          )}
          <div className="min-w-0 flex-1">
            <span className="text-sm font-bold text-foreground leading-tight block truncate">
              {displayName}
            </span>
            {diagramName && (
              <span className="text-[11px] text-muted-foreground block truncate mt-0.5">
                {t("externalElement.nodeFromDiagram", { name: diagramName })}
              </span>
            )}
            {broken && (
              <span role="alert" className="text-[11px] font-medium text-destructive block mt-0.5">
                {d.referenceStatus === "missing-diagram"
                  ? t("externalElement.brokenDiagram")
                  : t("externalElement.brokenElement")}
              </span>
            )}
            {!diagramName && !d.referenceDiagramId && (
              <span className="text-[11px] text-muted-foreground/60 italic block mt-0.5">
                {t("externalElement.nodeNotLinked")}
              </span>
            )}
          </div>
        </div>

        {hasLink && (
          <div className="mt-2 flex items-center gap-1.5">
            {d.onOpenInCanvas && (
              <button
                type="button"
                onClick={handleOpenInCanvas}
                className="mt-2 flex items-center gap-1 text-[11px] text-primary hover:text-primary/80 hover:underline transition-colors"
              >
                <ArrowUpRight className="h-3 w-3" />
                {t("externalElement.nodeOpenInCanvas")}
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenNewTab}
              title={t("externalElement.nodeOpenNewTab")}
              className={[
                "flex items-center justify-center rounded px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground hover:bg-muted transition-colors",
                d.onOpenInCanvas ? "" : "flex-1 gap-1",
              ].join(" ")}
            >
              <ExternalLink className="h-3 w-3" />
              {!d.onOpenInCanvas && <span>{t("externalElement.nodeOpenNewTab")}</span>}
            </button>
          </div>
        )}
      </div>
    );
  },
);

ExternalElementNode.displayName = "ExternalElementNode";

export default ExternalElementNode;
