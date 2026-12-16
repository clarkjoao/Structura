import { Suspense, lazy, memo, useCallback, useEffect, useRef, useState } from "react";
import { Handle, NodeResizer, type Node, type NodeProps } from "@xyflow/react";
import { ChevronDown, ChevronUp, FileText } from "lucide-react";
import { usePanelActions } from "@/features/canvas/panels/ElementPanel/panelSource";
import { useResolvedComponentIcon } from "@/features/canvas/components/icons/componentIconLookupContext";
import { CustomIconRenderer } from "@/features/canvas/components/icons/CustomIconRenderer";
import {
  NOTE_DEFAULT_DARK,
  NOTE_DEFAULT_LIGHT,
} from "@/features/canvas/panels/ElementPanel/components/colorPresets";
import { useIsNodeHandleHighlighted } from "../contexts/highlightMembership";
import { KEY, keyIs } from "@/lib/core/keyboard";

import { useTranslation } from "react-i18next";
import { useCanvasTheme } from "@/lib/theme/canvasTheme";
import { CompareVersionBadges, VersionElementBadge } from "./VersionElementBadge";
import { usePresenceHighlight } from "@/features/canvas/contexts/PresenceHighlightContext";
import { singleIncomingTargetHandleId } from "./node-types/handle-spec";
import { useHandleSides } from "../contexts/ReadingDirectionContext";

const NoteMarkdown = lazy(() => import("./NoteMarkdown"));

const noteIncomingHandleClassName =
  "!border-background transition-[width,height,background-color,box-shadow] duration-150 !w-2.5 !h-2.5 !bg-muted-foreground";

/**
 * The one anchor this node offers: an incoming handle, shared by every edge
 * that arrives, and nothing on the right.
 *
 * There is deliberately no source handle. This is a thing the diagram points
 * at, so the arrow runs towards it and never back out — see
 * `SINGLE_INCOMING_HANDLES` in `node-types/handle-spec.ts`, which declares the
 * same and is what the edge handle assignment reads.
 */
function NoteEdgeHandles({ elementId }: { elementId: string }) {
  const { input } = useHandleSides();
  return (
    <Handle
      id={singleIncomingTargetHandleId(elementId)}
      type="target"
      position={input}
      className={noteIncomingHandleClassName}
    />
  );
}

export type NoteNodeData = {
  elementId: string;
  name: string;
  description: string;
  panelColor?: string;
  panelColorDark?: string;
  isSelected: boolean;
  isHighlighted?: boolean;
  onStartEdit?: () => void;

  onClickBody?: () => void;
  onInlineEditingChange?: (editing: boolean) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  /** Read surfaces: the note is read, not written — a click focuses it. */
  controlsDisabled?: boolean;
  versionBadge?: { name: string; color: string };
  compareBadges?: {
    a: { name: string; color: string };
    b: { name: string; color: string };
  };
};

function isDarkBg(color: string): boolean {
  if (color.startsWith("#")) {
    const hex = color.replace("#", "");
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    return r * 0.299 + g * 0.587 + b * 0.114 < 140;
  }
  const match = color.match(/hsl\(\s*([\d.]+)\s+([\d.]+)%?\s+([\d.]+)%?\s*\)/);
  if (match) {
    return parseFloat(match[3]) < 45;
  }
  return false;
}

const NoteNode = memo(({ data: d, selected }: NodeProps<Node<NoteNodeData>>) => {
  const { t } = useTranslation();
  const theme = useCanvasTheme();
  const elementId = d.elementId;
  const description = d.description;
  const onInlineEditingChange = d.onInlineEditingChange;
  const collapsed = d.collapsed ?? false;
  const onToggleCollapse = d.onToggleCollapse;
  const customDiagramIcon = useResolvedComponentIcon(elementId);
  const isHandleHighlighted = useIsNodeHandleHighlighted(elementId);
  const { updateComponent } = usePanelActions();

  const paperColor =
    theme === "dark"
      ? (d.panelColorDark ?? NOTE_DEFAULT_DARK)
      : (d.panelColor ?? NOTE_DEFAULT_LIGHT);
  const isSelected = selected || d.isSelected;
  const isHighlighted = (d.isHighlighted ?? false) || isHandleHighlighted;
  const isActive = isSelected || isHighlighted;
  const dark = isDarkBg(paperColor);
  const collabHighlight = usePresenceHighlight(elementId);
  const textClass = dark ? "text-white" : "text-[#111827]";
  const mutedClass = dark ? "text-white/60" : "text-[#111827]/50";

  const [isEditing, setIsEditing] = useState(false);
  const [draftValue, setDraftValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const skipCommitOnBlurRef = useRef(false);

  const handleStartEdit = useCallback(() => {
    if (collapsed) {
      onToggleCollapse?.();
      return;
    }
    setDraftValue(description ?? "");
    onInlineEditingChange?.(true);
    setIsEditing(true);
  }, [collapsed, description, onInlineEditingChange, onToggleCollapse]);

  useEffect(() => {
    if (!collapsed || !isEditing) return;
    skipCommitOnBlurRef.current = true;
    onInlineEditingChange?.(false);
    setIsEditing(false);
    setDraftValue("");
  }, [collapsed, isEditing, onInlineEditingChange]);

  useEffect(() => {
    d.onStartEdit = handleStartEdit;
    d.onClickBody = handleStartEdit;
  }, [d, handleStartEdit]);

  useEffect(() => {
    if (isEditing) {
      textareaRef.current?.focus();
      textareaRef.current?.select();
    }
  }, [isEditing]);

  const handleCommit = useCallback(() => {
    if (skipCommitOnBlurRef.current) {
      skipCommitOnBlurRef.current = false;
      return;
    }
    if (!isEditing) return;
    setIsEditing(false);
    onInlineEditingChange?.(false);
    if (draftValue !== description) {
      updateComponent(elementId, { description: draftValue });
    }
  }, [isEditing, draftValue, description, elementId, onInlineEditingChange, updateComponent]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (keyIs(e, KEY.ESCAPE)) {
        skipCommitOnBlurRef.current = true;
        onInlineEditingChange?.(false);
        setIsEditing(false);
        setDraftValue("");
      }
      e.stopPropagation();
    },
    [onInlineEditingChange],
  );

  const content = description?.trim() ?? "";
  const title = d.name?.trim() ?? "";
  const hasContent = content.length > 0;
  const descriptionPreview = content.replace(/\s+/g, " ").slice(0, 120);

  const selectedRing = "ring-2 ring-primary shadow-[0_0_0_2px_hsl(var(--primary)/0.3)]";
  const unselectedNoteShadow = "shadow-md hover:shadow-lg";

  if (collapsed) {
    return (
      <div
        aria-label={title ? t("noteNode.ariaWithTitle", { title }) : t("noteNode.ariaDefault")}
        className={`relative w-full h-full rounded-lg flex items-center gap-2 px-3 transition-all duration-200 overflow-hidden ${
          isActive ? selectedRing : unselectedNoteShadow
        } ${dark ? "border-2 border-white/25" : "border-2 border-border/60"}`}
        style={{
          backgroundColor: paperColor,
          boxShadow: isActive
            ? undefined
            : "0 4px 12px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)",
        }}
      >
        <NoteEdgeHandles elementId={elementId} />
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
        {customDiagramIcon ? (
          <CustomIconRenderer
            icon={customDiagramIcon}
            size={24}
            className={`shrink-0 ${mutedClass}`}
          />
        ) : (
          <FileText className={`h-4 w-4 shrink-0 ${mutedClass}`} strokeWidth={1.5} />
        )}
        <div className="min-w-0 flex-1">
          <span className={`text-sm font-semibold truncate block ${textClass}`}>
            {title || t("noteNode.titleFallback")}
          </span>
          {hasContent && (
            <span className={`text-[11px] truncate block ${mutedClass}`}>{descriptionPreview}</span>
          )}
        </div>
        {onToggleCollapse && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCollapse();
            }}
            aria-label={t("noteNode.expandAria")}
            aria-expanded={false}
            className={`shrink-0 p-1 rounded hover:bg-black/10 ${mutedClass} hover:opacity-100`}
            title={t("noteNode.expandTitle")}
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        )}
      </div>
    );
  }

  return (
    <>
      <NodeResizer
        minWidth={200}
        minHeight={150}
        isVisible={isSelected && !isEditing}
        lineClassName="!border-transparent"
        handleClassName="!w-2 !h-2 !bg-foreground/40 !border-background !rounded-sm"
      />
      <div
        aria-label={title ? t("noteNode.ariaWithTitle", { title }) : t("noteNode.ariaDefault")}
        className={`relative flex flex-col w-full h-full overflow-hidden transition-shadow duration-200 ${
          isActive ? selectedRing : unselectedNoteShadow
        }`}
        style={{
          backgroundColor: paperColor,
          boxShadow: isActive
            ? undefined
            : "0 4px 12px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)",
        }}
      >
        <NoteEdgeHandles elementId={elementId} />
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
          className={`flex items-center gap-2 px-5 py-2.5 border-b ${dark ? "border-white/20" : "border-border/60"}`}
          style={{ minHeight: 36 }}
        >
          {customDiagramIcon ? (
            <CustomIconRenderer
              icon={customDiagramIcon}
              size={24}
              className={`shrink-0 ${mutedClass}`}
            />
          ) : (
            <FileText className={`h-4 w-4 shrink-0 ${mutedClass}`} strokeWidth={1.5} />
          )}
          <span className={`text-xs font-medium truncate flex-1 ${mutedClass}`}>
            {title || t("noteNode.titleFallback")}
          </span>
          {onToggleCollapse && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleCollapse();
              }}
              aria-label={t("noteNode.collapseAria")}
              aria-expanded={true}
              className={`shrink-0 p-1 rounded hover:bg-black/10 ${mutedClass} hover:opacity-100`}
              title={t("noteNode.collapseTitle")}
            >
              <ChevronUp className="h-4 w-4" />
            </button>
          )}
        </div>

        <div
          className="flex-1 min-h-0 overflow-hidden"
          onClick={(e) => {
            if (isEditing || d.controlsDisabled) return;
            e.stopPropagation();
            handleStartEdit();
          }}
        >
          {isEditing ? (
            <textarea
              ref={textareaRef}
              value={draftValue}
              onChange={(e) => setDraftValue(e.target.value)}
              onBlur={handleCommit}
              onKeyDown={handleKeyDown}
              className={`w-full h-full resize-none border-none outline-none bg-transparent px-5 py-4 text-[13px] leading-relaxed font-mono ${textClass}`}
              style={{ fontFamily: "ui-monospace, SFMono-Regular, monospace" }}
              placeholder={t("noteNode.emptyHint")}
            />
          ) : (
            <div
              className={`flex-1 overflow-auto px-5 py-4 h-full ${textClass}`}
              style={{ fontFamily: "ui-serif, Georgia, serif" }}
            >
              {hasContent ? (
                <div
                  className={`prose prose-sm prose-neutral max-w-none ${dark ? "prose-invert" : ""}`}
                >
                  <Suspense
                    fallback={<p className="mb-2 text-[13px] leading-relaxed">{content}</p>}
                  >
                    <NoteMarkdown content={content} />
                  </Suspense>
                </div>
              ) : (
                <p className={`text-sm italic px-5 py-4 ${mutedClass}`}>
                  {t("noteNode.emptyHint")}
                </p>
              )}
            </div>
          )}
        </div>

        <div className={`h-2 shrink-0 ${dark ? "bg-white/5" : "bg-foreground/[0.02]"}`} />
      </div>
    </>
  );
});

NoteNode.displayName = "NoteNode";

export default NoteNode;
