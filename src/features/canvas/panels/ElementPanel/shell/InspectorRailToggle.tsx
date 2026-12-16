import { PanelRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { PanelRailButton } from "@/components/PanelRail";
import { useCanvasPreferencesStore } from "@/features/canvas/preferences";

/**
 * The inspector's button on the panel rail: folds the panel away and brings it back.
 *
 * `displacedBy` is set while another panel holds the inspector's column (flows): the button
 * then reads as off, and pressing it hands the column back instead of folding anything.
 */
export function InspectorRailToggle({
  disabled,
  displacedBy,
}: {
  disabled?: boolean;
  displacedBy?: { onReclaim: () => void };
}) {
  const { t } = useTranslation();
  const collapsed = useCanvasPreferencesStore((s) => s.elementPanelCollapsed);
  const setCollapsed = useCanvasPreferencesStore((s) => s.setElementPanelCollapsed);
  return (
    <PanelRailButton
      label={t("panelShell.inspector")}
      icon={<PanelRight className="h-4 w-4" />}
      active={!collapsed && !disabled && !displacedBy}
      disabled={disabled}
      onClick={() => {
        if (displacedBy) {
          displacedBy.onReclaim();
          setCollapsed(false);
          return;
        }
        setCollapsed(!collapsed);
      }}
    />
  );
}
