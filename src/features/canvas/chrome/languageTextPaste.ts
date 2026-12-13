import { toast } from "sonner";
import i18n from "@/infrastructure/i18n/i18n";
import { useDiagramStore } from "@/features/diagram/store/diagram.store";
import { getCachedCanvasSnapshot } from "@/features/diagram";
import { detectLanguage } from "@/features/languages/detect";
import { importText, type LanguageImportOutcome } from "@/features/languages/service";
import { resolveLanguageText } from "@/features/languages/text";
import { layoutScopedNodes } from "../layout/layoutScopedNodes";
import { useCanvasSelectionStore } from "../hooks/useCanvasSelectionStore";

/**
 * Text pasted on the canvas in a language Structura can draw (ADR-0015): a Mermaid flowchart or
 * sequence diagram, opscr manifests when the plugin is on. Decided synchronously — the caller must
 * know at once whether to consume the paste event — and imported afterwards: one undo step, the
 * new elements selected and laid out around the paste position.
 *
 * Returns false (the paste is left alone) when no registered language that can parse recognises
 * the text.
 */
export function pasteLanguageText(text: string, anchor: { x: number; y: number }): boolean {
  if (!text.trim()) return false;
  const language = detectLanguage(text);
  if (!language?.canParse) return false;
  void importLanguageText(language.id, text, anchor);
  return true;
}

/**
 * Import `text` in the language `languageId` into the active diagram — validated first, one undo
 * step — then toast the outcome, select what was added and lay it out around `anchor`. Resolves
 * to the import's outcome. Shared by the canvas paste, the Import modal and the agent bridge.
 */
export async function importLanguageText(
  languageId: string,
  text: string,
  anchor: { x: number; y: number },
): Promise<LanguageImportOutcome> {
  let outcome: LanguageImportOutcome;
  try {
    outcome = await importText(languageId, text);
  } catch (error: unknown) {
    console.error("[languages] import failed", error);
    toast.error(i18n.t("languages.paste.failed"));
    return { ok: false, reason: "importer-failed", error };
  }
  await afterImport(outcome, anchor);
  return outcome;
}

/** Whether an import added anything. */
export const importAddedSomething = (outcome: LanguageImportOutcome): boolean =>
  outcome.ok && outcome.importedComponentIds.length > 0;

const t = (key: string, values?: Record<string, string | number>) => i18n.t(key, values);

async function afterImport(
  outcome: LanguageImportOutcome,
  anchor: { x: number; y: number },
): Promise<void> {
  if (!outcome.ok) {
    if (outcome.reason === "invalid") {
      const first = outcome.problems.find((problem) => problem.severity === "error");
      const where = first?.line ? `${first.line}: ` : "";
      toast.error(
        i18n.t("languages.paste.invalid", {
          problem: first ? where + resolveLanguageText(first.message, t, i18n.language) : "",
        }),
      );
    } else {
      toast.error(i18n.t("languages.paste.failed"));
    }
    return;
  }
  const { importedComponentIds: nodeIds, importedConnectionIds: connectionIds } = outcome;
  if (outcome.warnings.length > 0) {
    toast.warning(i18n.t("plugins.importWarnings", { warnings: outcome.warnings.join("; ") }));
  }
  if (nodeIds.length === 0) return;
  toast.success(
    i18n.t("languages.paste.imported", {
      count: nodeIds.length,
      flows: outcome.importedFlowIds.length,
    }),
  );

  const selection = useCanvasSelectionStore.getState();
  selection.setSelectedNodeId(nodeIds[0] ?? null);
  selection.setSelectedNodeIds(new Set(nodeIds));
  selection.setSelectedEdgeId(null);

  // Read now: the import just wrote these elements.
  const state = useDiagramStore.getState();
  const diagram = state.activeDiagramId ? state.diagrams[state.activeDiagramId] : undefined;
  if (!diagram) return;
  const resolved = getCachedCanvasSnapshot(diagram);
  await layoutScopedNodes({
    nodeIds,
    connectionIds,
    components: resolved.components,
    connections: resolved.connections,
    nodeLayouts: resolved.nodeLayouts,
    anchor,
    activeDiagramId: diagram.id,
    applyAutoLayout: state.applyAutoLayout,
  }).catch((error: unknown) => {
    console.error("[languages] layout after import failed", error);
  });
}
