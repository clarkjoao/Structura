import type { ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Diagram } from "@/features/diagram";
import type { DiagramGroup } from "@/pages/dashboard/groupDiagrams";

interface DiagramGroupsProps {
  groups: readonly DiagramGroup[];
  collapsedKeys: ReadonlySet<string>;
  onToggleGroup: (key: string) => void;
  levelLabels: Record<string, string>;
  /** Selected diagrams stay selected when their group folds, so the header says so. */
  isDiagramSelected: (id: string) => boolean;
  renderDiagrams: (diagrams: Diagram[]) => ReactNode;
}

/** Collapsible sections over the diagram list; the host renders each section's body. */
export function DiagramGroups({
  groups,
  collapsedKeys,
  onToggleGroup,
  levelLabels,
  isDiagramSelected,
  renderDiagrams,
}: DiagramGroupsProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => {
        const collapsed = collapsedKeys.has(group.key);
        const label =
          group.value === null
            ? t("dashboard.group.noDomain")
            : (levelLabels[group.value] ?? group.value);
        const selected = group.diagrams.filter((d) => isDiagramSelected(d.id)).length;
        const Chevron = collapsed ? ChevronRight : ChevronDown;
        return (
          <section key={group.key} aria-label={label}>
            <button
              type="button"
              aria-expanded={!collapsed}
              onClick={() => onToggleGroup(group.key)}
              className="mb-2 flex w-full items-center gap-1.5 text-left text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              <Chevron className="h-3.5 w-3.5" />
              <span className="truncate">{label}</span>
              <span className="font-normal">({group.diagrams.length})</span>
              {collapsed && selected > 0 && (
                <span className="ml-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                  {t("dashboard.group.selectedCount", { count: selected })}
                </span>
              )}
            </button>
            {!collapsed && renderDiagrams(group.diagrams)}
          </section>
        );
      })}
    </div>
  );
}
