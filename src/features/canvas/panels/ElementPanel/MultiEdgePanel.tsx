import { usePanelActions, usePanelConnections } from "./panelSource";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Spline, Trash2 } from "lucide-react";
import type { Connection, ConnectionDirection, ConnectionInteraction } from "@/features/diagram";
import { resolveConnectionSemantics } from "@/features/diagram";
import { ChoicePills } from "./ConnectionPanel";
import { interactionPatch, kindPatch } from "./connectionPatches";
import TechnologyCombobox from "./components/TechnologyCombobox";
import { SelectionScopeChip } from "./shell/SelectionScopeChip";
import { PANEL_LABEL_CLASS, PanelHeader, PanelSection } from "./shell";

interface MultiEdgePanelProps {
  /** The selected connections' ids, at least two. */
  edgeIds: readonly string[];
  onClose: () => void;
}

const INTERACTIONS: readonly ConnectionInteraction[] = ["sync", "async"];
const KINDS = ["call", "event", "command", "dependency"] as const;
const DIRECTIONS: readonly Exclude<ConnectionDirection, "reverse">[] = [
  "unidirectional",
  "bidirectional",
];

/** The value every connection shares, or undefined when they differ ("mixed"). */
function common<V>(connections: readonly Connection[], read: (c: Connection) => V): V | undefined {
  const first = connections[0];
  if (!first) return undefined;
  const value = read(first);
  return connections.every((c) => read(c) === value) ? value : undefined;
}

/**
 * The inspector for several selected connections: the same choices as one connection's panel
 * (interaction, kind, direction, technology) applied to all of them as one undo step. A choice on
 * which they differ shows no pill selected until one is picked.
 */
const MultiEdgePanel = ({ edgeIds, onClose }: MultiEdgePanelProps) => {
  const { t } = useTranslation();
  const connections = usePanelConnections();
  const { updateConnections, removeElements } = usePanelActions();
  const selected = useMemo(
    () => edgeIds.flatMap((id) => connections[id] ?? []),
    [edgeIds, connections],
  );

  const interactionOptions = INTERACTIONS.map((value) => ({
    value,
    label: t(`connectionPanel.interactions.${value}`),
  }));
  const kindOptions = KINDS.map((value) => ({
    value,
    label: t(`connectionPanel.kinds.${value}`),
  }));
  const directionOptions = DIRECTIONS.map((value) => ({ value, label: t(`common.${value}`) }));

  const technology = common(selected, (c) => c.technology ?? "");
  const remove = () => {
    removeElements([], [...edgeIds]);
    onClose();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader
        icon={<Spline className="h-3.5 w-3.5" />}
        typeLabel={t("multiEdgePanel.title", { count: selected.length })}
        name={t("multiEdgePanel.title", { count: selected.length })}
        namePlaceholder=""
        subheader={<SelectionScopeChip nodes={0} edges={selected.length} />}
        menu={[
          {
            key: "delete",
            label: t("multiEdgePanel.remove", { count: selected.length }),
            icon: Trash2,
            destructive: true,
            onSelect: remove,
          },
        ]}
        onClose={onClose}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <PanelSection title={t("panelShell.sectionWhat")}>
          <ChoicePills
            label={t("connectionPanel.interaction")}
            options={interactionOptions}
            value={common(selected, (c) => resolveConnectionSemantics(c).interaction)}
            onChange={(interaction) =>
              updateConnections(
                selected.map((c) => c.id),
                (c) => interactionPatch(c, interaction),
              )
            }
          />
          <ChoicePills
            label={t("connectionPanel.kind")}
            options={kindOptions}
            value={common(selected, (c) => resolveConnectionSemantics(c).kind)}
            onChange={(kind) =>
              updateConnections(
                selected.map((c) => c.id),
                (c) => kindPatch(c, kind),
              )
            }
          />
          <ChoicePills
            label={t("common.direction")}
            options={directionOptions}
            value={common(selected, (c) =>
              c.direction === "bidirectional" ? "bidirectional" : "unidirectional",
            )}
            onChange={(direction) =>
              updateConnections(
                selected.map((c) => c.id),
                { direction },
              )
            }
          />
          <div>
            <span className={PANEL_LABEL_CLASS}>{t("connectionPanel.technologyTransport")}</span>
            <TechnologyCombobox
              value={technology ?? ""}
              onSelect={(v) =>
                updateConnections(
                  selected.map((c) => c.id),
                  { technology: v || undefined },
                )
              }
            />
            {technology === undefined && (
              <p className="mt-1 text-[11px] text-muted-foreground">{t("multiEdgePanel.mixed")}</p>
            )}
          </div>
        </PanelSection>
      </div>
    </div>
  );
};

export default MultiEdgePanel;
