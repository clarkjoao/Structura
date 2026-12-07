import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { LegendOverride } from "@/features/diagram/model/diagram.types";
import { legendEntryName, type LegendCommunicationEntry } from "@/features/diagram/utils/legend";

/** The name of an entry, translated: the author's own, else generated (`legendEntryName`). */
export function useLegendEntryName(): (
  entry: LegendCommunicationEntry,
  override?: LegendOverride,
) => string {
  const { t } = useTranslation();
  return useCallback(
    (entry, override) =>
      legendEntryName(entry, override, {
        kind: (kind) => t(`connectionPanel.kinds.${kind}`),
        interaction: (interaction) => t(`connectionPanel.interactions.${interaction}`),
      }),
    [t],
  );
}
