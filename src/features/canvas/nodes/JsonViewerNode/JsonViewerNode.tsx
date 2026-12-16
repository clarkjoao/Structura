import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Handle, NodeResizer, useReactFlow, type Node, type NodeProps } from "@xyflow/react";
import { useCodeEditor, type CodeEditorProps as EditorProps } from "@/lib/code-editor/codeEditor";
import { Braces, Check, ChevronDown, ChevronUp, Pencil, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { usePanelActions } from "@/features/canvas/panels/ElementPanel/panelSource";
import { useCanvasTheme } from "@/lib/theme/canvasTheme";
import { CompareVersionBadges, VersionElementBadge } from "../VersionElementBadge";
import { singleIncomingTargetHandleId } from "../node-types/handle-spec";
import type { JsonViewerNodeData, JsonViewerMode } from "./JsonViewerNode.types";
import { jsonOutline, type JsonOutline } from "./jsonOutline";
import { useHandleSides } from "../../contexts/ReadingDirectionContext";

const COLLAPSED_W = 240;
const COLLAPSED_H = 88;
const EXPANDED_MIN_W = 320;
const EXPANDED_MIN_H = 260;
/** Rows the collapsed outline shows; the last says how many more there are. */
const OUTLINE_ROWS = 3;

const jsonViewerIncomingHandleClassName =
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
function JsonViewerEdgeHandles({ elementId }: { elementId: string }) {
  const { input } = useHandleSides();
  return (
    <Handle
      id={singleIncomingTargetHandleId(elementId)}
      type="target"
      position={input}
      className={jsonViewerIncomingHandleClassName}
    />
  );
}

function isValidJson(raw: string): boolean {
  try {
    JSON.parse(raw);
    return true;
  } catch {
    return false;
  }
}

/**
 * The collapsed body: the payload's top level, one key a row with the kind of value it holds —
 * the shape reads at a glance, where its first characters did not.
 */
function JsonOutlineRows({ outline }: { outline: JsonOutline }) {
  const { t } = useTranslation();
  if (!outline.valid) {
    return (
      <p className="flex-1 px-3 py-2 text-[11px] text-destructive">
        {t("jsonViewer.invalidShort")}
      </p>
    );
  }
  if (outline.entries.length === 0) {
    return (
      <p className="flex-1 px-3 py-2 font-mono text-[11px] text-muted-foreground">
        {outline.root === "object"
          ? t("jsonViewer.emptyObject")
          : outline.root === "array"
            ? t("jsonViewer.emptyArray")
            : t(`jsonViewer.kinds.${outline.root}`, { count: 0 })}
      </p>
    );
  }
  // More than fit: the last row says how many are left instead of naming one more key.
  const overflow = outline.total > outline.entries.length;
  const shown = overflow ? outline.entries.slice(0, -1) : outline.entries;
  const more = outline.total - shown.length;
  return (
    <dl className="min-h-0 flex-1 overflow-hidden px-3 py-1 text-[11px] leading-4">
      {shown.map((entry) => (
        <div key={entry.key} className="flex items-baseline gap-2">
          <dt className="min-w-0 flex-1 truncate font-mono text-foreground">{entry.key}</dt>
          <dd className="shrink-0 text-muted-foreground">
            {t(`jsonViewer.kinds.${entry.kind}`, { count: entry.size ?? 0 })}
          </dd>
        </div>
      ))}
      {overflow && <p className="text-muted-foreground">{t("jsonViewer.more", { count: more })}</p>}
    </dl>
  );
}

const JsonViewerNode = memo(
  ({ data: diagramNodeData, selected }: NodeProps<Node<JsonViewerNodeData>>) => {
    const { t } = useTranslation();
    const theme = useCanvasTheme();
    const Editor = useCodeEditor();
    const onInlineEditingChange = diagramNodeData.onInlineEditingChange;
    const { updateComponent, updateNodeLayout } = usePanelActions();
    const { getNode } = useReactFlow();

    const isActive = selected || diagramNodeData.isSelected;
    const [mode, setMode] = useState<JsonViewerMode>("collapsed");
    const [draft, setDraft] = useState(diagramNodeData.jsonContent ?? "{}");
    const [parseError, setParseError] = useState(false);
    const lastExpandedSizeRef = useRef<{ width: number; height: number } | null>(null);

    const isExpanded = mode === "expanded" || mode === "editing";
    const isEditing = mode === "editing";

    useEffect(() => {
      if (!isEditing) {
        setDraft(diagramNodeData.jsonContent ?? "{}");
      }
    }, [diagramNodeData.jsonContent, isEditing]);

    const expandToEditingLayout = useCallback(() => {
      const node = getNode(diagramNodeData.elementId);
      if (!node) return;
      const position = { x: node.position.x, y: node.position.y };
      const restored = lastExpandedSizeRef.current;
      const layoutWidth = diagramNodeData.layoutWidth;
      const layoutHeight = diagramNodeData.layoutHeight;
      const width = restored
        ? Math.max(restored.width, EXPANDED_MIN_W)
        : Math.max(layoutWidth, EXPANDED_MIN_W);
      const height = restored
        ? Math.max(restored.height, EXPANDED_MIN_H)
        : Math.max(layoutHeight, EXPANDED_MIN_H);
      updateNodeLayout(diagramNodeData.elementId, position, { width, height });
    }, [
      diagramNodeData.elementId,
      diagramNodeData.layoutWidth,
      diagramNodeData.layoutHeight,
      getNode,
      updateNodeLayout,
    ]);

    const handleStartEdit = useCallback(() => {
      if (mode === "collapsed") {
        expandToEditingLayout();
      }
      setDraft(diagramNodeData.jsonContent ?? "{}");
      setParseError(false);
      onInlineEditingChange?.(true);
      setMode("editing");
    }, [mode, expandToEditingLayout, diagramNodeData.jsonContent, onInlineEditingChange]);

    useLayoutEffect(() => {
      diagramNodeData.onStartEdit = handleStartEdit;
    }, [diagramNodeData, handleStartEdit]);

    const handleToggleExpand = useCallback(() => {
      const node = getNode(diagramNodeData.elementId);
      if (!node) return;

      const position = { x: node.position.x, y: node.position.y };

      if (mode === "collapsed") {
        const restored = lastExpandedSizeRef.current;
        const layoutWidth = diagramNodeData.layoutWidth;
        const layoutHeight = diagramNodeData.layoutHeight;
        const width = restored
          ? Math.max(restored.width, EXPANDED_MIN_W)
          : Math.max(layoutWidth, EXPANDED_MIN_W);
        const height = restored
          ? Math.max(restored.height, EXPANDED_MIN_H)
          : Math.max(layoutHeight, EXPANDED_MIN_H);
        updateNodeLayout(diagramNodeData.elementId, position, { width, height });
        setMode("expanded");
        return;
      }

      if (isEditing) {
        setDraft(diagramNodeData.jsonContent ?? "{}");
        setParseError(false);
        onInlineEditingChange?.(false);
      }

      const measuredWidth = node.measured?.width ?? diagramNodeData.layoutWidth;
      const measuredHeight = node.measured?.height ?? diagramNodeData.layoutHeight;
      if (measuredWidth > COLLAPSED_W + 1 || measuredHeight > COLLAPSED_H + 1) {
        lastExpandedSizeRef.current = {
          width: Math.max(measuredWidth, EXPANDED_MIN_W),
          height: Math.max(measuredHeight, EXPANDED_MIN_H),
        };
      }

      updateNodeLayout(diagramNodeData.elementId, position, {
        width: COLLAPSED_W,
        height: COLLAPSED_H,
      });
      setMode("collapsed");
      setParseError(false);
    }, [
      mode,
      isEditing,
      diagramNodeData.elementId,
      diagramNodeData.jsonContent,
      diagramNodeData.layoutWidth,
      diagramNodeData.layoutHeight,
      getNode,
      onInlineEditingChange,
      updateNodeLayout,
    ]);

    const handleCommit = useCallback(() => {
      if (!isValidJson(draft)) {
        setParseError(true);
        return;
      }
      setParseError(false);
      updateComponent(diagramNodeData.elementId, { jsonContent: draft });
      onInlineEditingChange?.(false);
      setMode("expanded");
    }, [draft, diagramNodeData.elementId, onInlineEditingChange, updateComponent]);

    const handleCancelEdit = useCallback(() => {
      setDraft(diagramNodeData.jsonContent ?? "{}");
      setParseError(false);
      onInlineEditingChange?.(false);
      setMode("expanded");
    }, [diagramNodeData.jsonContent, onInlineEditingChange]);

    const outline = jsonOutline(diagramNodeData.jsonContent ?? "{}", OUTLINE_ROWS);
    const editorTheme = theme === "dark" ? "vs-dark" : "light";

    return (
      <>
        <JsonViewerEdgeHandles elementId={diagramNodeData.elementId} />

        <NodeResizer
          minWidth={EXPANDED_MIN_W}
          minHeight={EXPANDED_MIN_H}
          isVisible={isActive && isExpanded}
          lineClassName="!border-transparent"
          handleClassName="!w-2 !h-2 !bg-foreground/40 !border-background !rounded-sm"
        />

        <div
          aria-label={t("jsonViewer.ariaLabel", { name: diagramNodeData.name })}
          className={cn(
            "flex flex-col overflow-hidden rounded-md border",
            "bg-card text-card-foreground transition-shadow duration-200",
            isActive
              ? "border-primary ring-2 ring-primary/30 shadow-lg"
              : "border-border shadow-md hover:shadow-lg",
          )}
          style={
            isExpanded
              ? { width: "100%", height: "100%" }
              : { width: COLLAPSED_W, height: COLLAPSED_H }
          }
        >
          {diagramNodeData.compareBadges && (
            <CompareVersionBadges
              a={diagramNodeData.compareBadges.a}
              b={diagramNodeData.compareBadges.b}
            />
          )}
          {!diagramNodeData.compareBadges && diagramNodeData.versionBadge && (
            <VersionElementBadge
              name={diagramNodeData.versionBadge.name}
              color={diagramNodeData.versionBadge.color}
            />
          )}

          <div
            className={cn(
              "drag-handle flex items-center gap-2 px-3 bg-muted/60 border-b border-border shrink-0",
              isExpanded ? "cursor-grab active:cursor-grabbing h-9" : "h-8",
            )}
          >
            {diagramNodeData.customColor && (
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: diagramNodeData.customColor }}
              />
            )}
            <Braces className="h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={1.5} />
            <span className="text-xs font-semibold truncate flex-1">
              {diagramNodeData.name || t("jsonViewer.unnamed")}
            </span>
            {diagramNodeData.schemaRef && (
              <span className="text-[10px] text-muted-foreground shrink-0 truncate max-w-[80px]">
                {diagramNodeData.schemaRef}
              </span>
            )}

            {isExpanded && !isEditing && (
              <button
                type="button"
                onClick={handleStartEdit}
                className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground nodrag"
                aria-label={t("jsonViewer.edit")}
              >
                <Pencil className="h-3 w-3" />
              </button>
            )}
            {isEditing && (
              <>
                <button
                  type="button"
                  onClick={handleCommit}
                  className="p-1 rounded hover:bg-accent text-green-500 hover:text-green-400 nodrag"
                  aria-label={t("jsonViewer.confirm")}
                >
                  <Check className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground nodrag"
                  aria-label={t("common.cancel")}
                >
                  <X className="h-3 w-3" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleToggleExpand}
              className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground nodrag"
              aria-label={isExpanded ? t("jsonViewer.collapse") : t("jsonViewer.expand")}
            >
              {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          </div>

          {!isExpanded ? (
            <JsonOutlineRows outline={outline} />
          ) : (
            <div className="flex-1 min-h-0 relative nodrag nowheel">
              {parseError && (
                <div className="absolute top-0 left-0 right-0 z-10 bg-destructive/10 border-b border-destructive/30 px-3 py-1 text-[11px] text-destructive">
                  {t("jsonViewer.invalidJson")}
                </div>
              )}
              <Editor
                height="100%"
                language="json"
                theme={editorTheme}
                value={isEditing ? draft : (diagramNodeData.jsonContent ?? "{}")}
                onChange={(value: Parameters<NonNullable<EditorProps["onChange"]>>[0]) => {
                  if (isEditing) setDraft(value ?? "");
                }}
                options={{
                  readOnly: !isEditing,
                  minimap: { enabled: false },
                  fontSize: 11,
                  lineNumbers: "off",
                  scrollBeyondLastLine: false,
                  wordWrap: "on",
                  folding: true,
                  renderLineHighlight: isEditing ? "line" : "none",
                  scrollbar: { vertical: "auto", horizontal: "hidden" },
                  overviewRulerLanes: 0,
                  hideCursorInOverviewRuler: true,
                  contextmenu: false,
                }}
                onMount={(editor: Parameters<NonNullable<EditorProps["onMount"]>>[0]) => {
                  editor.getDomNode()?.addEventListener("keydown", (keyboardEvent: Event) => {
                    keyboardEvent.stopPropagation();
                  });
                }}
              />
            </div>
          )}
        </div>
      </>
    );
  },
);

JsonViewerNode.displayName = "JsonViewerNode";

export default JsonViewerNode;
