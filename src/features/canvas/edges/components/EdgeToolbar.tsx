import { RotateCcw, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { EdgeStyle, EdgeMarker, Point } from "@/features/diagram";
import {
  ColorPicker,
  EdgeStyleDropdown,
  MarkerCapsDropdown,
} from "@/features/canvas/selection-actions";
import {
  dropdownToEdgeStyle,
  edgeStyleToDropdown,
} from "@/features/canvas/selection-actions/edgeStyleMapping";
import { FloatingSelectionToolbar } from "@/features/canvas/selection-actions/FloatingSelectionToolbar";
import { saveLastEdgeStyle } from "@/features/diagram/utils/edge-style";
import { RouteThroughRefButton } from "@/features/canvas/shared/RouteThroughRefButton";

interface EdgeToolbarProps {
  anchor: Point;
  /** The label's size on screen, centred on `anchor`; the toolbar sits clear of it. */
  labelSize?: { width: number; height: number };
  canReset: boolean;
  onReset: () => void;
  onDelete: () => void;
  // Extended style controls
  edgeStyle?: EdgeStyle;
  edgeColor?: string;
  markerStart?: EdgeMarker;
  markerEnd?: EdgeMarker;
  onStyleChange?: (style: EdgeStyle) => void;
  onColorChange?: (color: string) => void;
  onMarkerStartChange?: (cap: EdgeMarker) => void;
  onMarkerEndChange?: (cap: EdgeMarker) => void;
  /** The edge's connection, to draw it through a reference to its target. */
  routeConnectionId?: string;
  /** Several edges are selected: one toolbar, at the top centre of the canvas. */
  centered?: boolean;
}

/** Floating actions anchored above a selected edge. */
export function EdgeToolbar({
  anchor,
  labelSize,
  canReset,
  onReset,
  onDelete,
  edgeStyle,
  edgeColor,
  markerStart,
  markerEnd,
  onStyleChange,
  onColorChange,
  onMarkerStartChange,
  onMarkerEndChange,
  routeConnectionId,
  centered = false,
}: EdgeToolbarProps) {
  const { t } = useTranslation();

  const hasStyleControls = !!onStyleChange;

  return (
    <FloatingSelectionToolbar
      flowRect={{ x: anchor.x, y: anchor.y, width: 0, height: 0 }}
      centered={centered}
      {...(labelSize ? { screenClearance: labelSize } : {})}
    >
      <div
        className="flex items-center gap-0.5 rounded-md border border-border bg-card px-1 py-0.5 shadow-lg"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Style controls — only when callback provided */}
        {hasStyleControls && (
          <>
            <EdgeStyleDropdown
              currentStyle={edgeStyleToDropdown(edgeStyle)}
              onChangeStyle={(displayValue) => {
                const style = dropdownToEdgeStyle(displayValue);
                // Remember the pick so the next edge created starts in the same style.
                saveLastEdgeStyle(style);
                onStyleChange!(style);
              }}
            />
            <ColorPicker selectedColor={edgeColor} onSelectColor={onColorChange!} />
            <MarkerCapsDropdown
              currentCap={markerStart}
              onChangeCap={onMarkerStartChange!}
              capType="start"
            />
            <MarkerCapsDropdown
              currentCap={markerEnd}
              onChangeCap={onMarkerEndChange!}
              capType="end"
            />
          </>
        )}

        {routeConnectionId && <RouteThroughRefButton connectionId={routeConnectionId} />}

        {/* Reset path — only when there are control points */}
        {canReset && (
          <button
            type="button"
            title={t("customEdge.resetPoints")}
            aria-label={t("customEdge.resetPoints")}
            className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground
                       transition-colors hover:bg-surface-hover hover:text-foreground"
            onClick={(event) => {
              event.stopPropagation();
              onReset();
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}

        {/* Delete */}
        <button
          type="button"
          title={t("customEdge.deleteEdge")}
          aria-label={t("customEdge.deleteEdge")}
          className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground
                     transition-colors hover:bg-destructive/10 hover:text-destructive"
          onClick={(event) => {
            event.stopPropagation();
            onDelete();
          }}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>
    </FloatingSelectionToolbar>
  );
}
