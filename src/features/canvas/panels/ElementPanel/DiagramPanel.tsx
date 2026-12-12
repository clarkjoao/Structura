import {
  usePanelActions,
  usePanelDiagram,
  usePanelDiagramId,
  useReadOnlyPanel,
} from "./panelSource";
import { Workflow } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Level } from "@/features/diagram";
import { useCanvasPreferencesStore } from "@/features/canvas/preferences";
import {
  CommitField,
  PANEL_INPUT_CLASS,
  PANEL_LABEL_CLASS,
  PanelHeader,
  PanelSection,
} from "./shell";
import { DiagramLegendSection } from "./DiagramLegendSection";

const LEVELS = ["context", "container", "component", "deployment"] as const;

/**
 * What the side panel shows when nothing is selected: the diagram itself — name, level,
 * description, and the generated legend. Each field subscribes alone, so an edit elsewhere in the
 * diagram does not re-render the panel.
 */
export default function DiagramPanel() {
  const { t } = useTranslation();
  const diagramId = usePanelDiagramId();
  const readOnly = useReadOnlyPanel();
  const diagram = usePanelDiagram();
  const { name, level, description } = diagram ?? {};
  const { updateDiagram, updateDiagramDescription } = usePanelActions();
  const setCollapsed = useCanvasPreferencesStore((s) => s.setElementPanelCollapsed);

  if (!diagramId || name === undefined || level === undefined) return null;

  const levelLabels: Record<(typeof LEVELS)[number], string> = {
    context: t("canvasToolbar.levelContext"),
    container: t("canvasToolbar.levelContainer"),
    component: t("canvasToolbar.levelComponent"),
    deployment: t("canvasToolbar.levelDeployment"),
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader
        icon={<Workflow className="h-3.5 w-3.5" />}
        typeLabel={t("diagramPanel.title")}
        name={name}
        namePlaceholder={t("diagramPanel.untitled")}
        onCommitName={(value) => updateDiagram(diagramId, { name: value })}
        menu={[]}
        onClose={() => setCollapsed(true)}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <PanelSection title={t("panelShell.sectionWhat")}>
          {readOnly ? (
            <div>
              <span className={PANEL_LABEL_CLASS}>{t("diagramPanel.level")}</span>
              <p className="text-sm text-foreground">
                {levelLabels[level as (typeof LEVELS)[number]] ?? level}
              </p>
            </div>
          ) : (
            <div>
              <label htmlFor="diagram-level" className={PANEL_LABEL_CLASS}>
                {t("diagramPanel.level")}
              </label>
              <select
                id="diagram-level"
                value={level}
                onChange={(event) =>
                  updateDiagram(diagramId, { level: event.target.value as Level })
                }
                className={PANEL_INPUT_CLASS}
              >
                {LEVELS.map((value) => (
                  <option key={value} value={value}>
                    {levelLabels[value]}
                  </option>
                ))}
                {!LEVELS.some((value) => value === level) && <option value={level}>{level}</option>}
              </select>
            </div>
          )}
          <CommitField
            label={t("common.description")}
            value={description ?? ""}
            multiline
            addLabel={t("panelShell.addDescription")}
            onCommit={(value) => updateDiagramDescription(diagramId, value)}
          />
        </PanelSection>
        <DiagramLegendSection diagramId={diagramId} />
      </div>
    </div>
  );
}
