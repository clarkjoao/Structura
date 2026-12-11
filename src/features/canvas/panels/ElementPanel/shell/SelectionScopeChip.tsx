import { useTranslation } from "react-i18next";

/** Says what a multiple selection holds: only nodes, only connections, or both. */
export function SelectionScopeChip({ nodes, edges }: { nodes: number; edges: number }) {
  const { t } = useTranslation();
  const scope = nodes > 0 && edges > 0 ? "both" : edges > 0 ? "edges" : "nodes";
  return (
    <span
      data-testid="selection-scope"
      className="inline-flex w-fit rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary"
    >
      {t(`selectionScope.${scope}`)}
    </span>
  );
}
