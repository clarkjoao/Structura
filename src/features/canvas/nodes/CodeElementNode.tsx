import { memo } from "react";
import { Handle, type Node, type NodeProps } from "@xyflow/react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { usePresenceHighlight } from "@/features/canvas/contexts/PresenceHighlightContext";
import {
  CODE_ELEMENT_FIXED_H,
  CODE_ELEMENT_ROW_H,
} from "@/features/diagram/model/code-element-size";
import type { CodeElementKind } from "@/features/diagram/model/component.types";
import { CompareVersionBadges, VersionElementBadge } from "./VersionElementBadge";
import { useHandleSides } from "../contexts/ReadingDirectionContext";

export type CodeElementNodeData = {
  elementId: string;
  name: string;
  codeKind: CodeElementKind;
  members: Array<{ id: string; text: string }>;
  customColor?: string;
  isSelected: boolean;
  versionBadge?: { name: string; color: string };
  compareBadges?: {
    a: { name: string; color: string };
    b: { name: string; color: string };
  };
};

const handleClass =
  "!border-background transition-[width,height,background-color,box-shadow] duration-150 !w-2.5 !h-2.5 !bg-muted-foreground";

/**
 * A code-level (C4 Level 4) box, drawn like a UML class: the kind and name on top, one line per
 * member below. Members are edited in the panel; the box only reads them, and its height follows
 * the member count (`derivesSize`).
 */
const CodeElementNode = memo(({ data: d, selected }: NodeProps<Node<CodeElementNodeData>>) => {
  const isActive = selected || d.isSelected;
  const sides = useHandleSides();
  const collabHighlight = usePresenceHighlight(d.elementId);
  const { t } = useTranslation();

  return (
    <div
      aria-label={t("codeElement.ariaLabel", { name: d.name })}
      className={cn(
        "relative flex h-full w-full flex-col overflow-hidden rounded-md border select-none",
        "bg-card text-card-foreground transition-shadow duration-200",
        isActive
          ? "border-primary ring-2 ring-primary/30 shadow-lg"
          : "border-border shadow-md hover:shadow-lg",
      )}
      style={d.customColor ? { borderColor: d.customColor } : undefined}
    >
      <Handle id="target-0" type="target" position={sides.input} className={handleClass} />
      <Handle id="source-0" type="source" position={sides.output} className={handleClass} />
      {collabHighlight ? (
        <div
          className="pointer-events-none absolute inset-0 z-10 rounded-md"
          style={{ boxShadow: `inset 0 0 0 2px ${collabHighlight.color}` }}
        />
      ) : null}
      {d.compareBadges ? (
        <CompareVersionBadges a={d.compareBadges.a} b={d.compareBadges.b} />
      ) : null}
      {!d.compareBadges && d.versionBadge ? (
        <VersionElementBadge name={d.versionBadge.name} color={d.versionBadge.color} />
      ) : null}

      <div
        className="flex shrink-0 flex-col justify-center border-b border-border bg-muted/70 px-3"
        style={{ height: CODE_ELEMENT_FIXED_H }}
      >
        <span className="text-[9px] font-semibold uppercase tracking-widest text-muted-foreground">
          {t(`codeElement.kinds.${d.codeKind}`)}
        </span>
        <span className="truncate font-mono text-xs font-semibold">
          {d.name || t("codeElement.unnamed")}
        </span>
      </div>
      {(d.members ?? []).map((member) => (
        <span
          key={member.id}
          className="shrink-0 truncate px-3 font-mono text-[11px] leading-5"
          style={{ height: CODE_ELEMENT_ROW_H }}
        >
          {member.text}
        </span>
      ))}
    </div>
  );
});

CodeElementNode.displayName = "CodeElementNode";

export default CodeElementNode;
