import { useCallback, type ReactNode } from "react";
import { useCanvasSelectionStore } from "../../hooks/useCanvasSelectionStore";
import { useCanvasPreferencesStore } from "@/features/canvas/preferences";
import { CollabEditingWarning } from "@/features/collaboration";
import { useElementTextLock } from "@/features/collaboration/hooks/useElementLocks";
import { PluginPanelSlot } from "@/features/plugins/components/PluginPanelSlot";
import { PanelExtensionsContext, type PanelExtensions } from "./panelExtensions.context";
import { DiagramLinkField } from "../../palette/DiagramLinkField";
import { ServiceLinkField } from "../../palette/ServiceLinkField";
import { focusDuplicatedNodes } from "../../focus/focusDuplicatedNodes";
import { commitKindName, runKindOutcome } from "../../chrome/kindElementActions";
import { MultiSelectPanel } from "../MultiSelectPanel";
import { EditorPanelLayout } from "./shell/EditorPanelLayout";
import { EditorPanelStore } from "./EditorPanelStore";

function ElementInspectorSections({ selectionIds }: { selectionIds: readonly string[] }) {
  return <PluginPanelSlot slot="element-inspector" selectionIds={selectionIds} />;
}

/** The tab last used per element type is a preference of this browser. */
function useStoredTabPreference(key: string): readonly [string | undefined, (tab: string) => void] {
  const stored = useCanvasPreferencesStore((s) => s.elementPanelTabByType[key]);
  const setTab = useCanvasPreferencesStore((s) => s.setElementPanelTab);
  const set = useCallback((tab: string) => setTab(key, tab), [setTab, key]);
  return [stored, set];
}

const EDITOR_EXTENSIONS: PanelExtensions = {
  CollabWarning: CollabEditingWarning,
  PluginSections: ElementInspectorSections,
  DiagramLinkField,
  ServiceLinkField,
  MultiSelect: MultiSelectPanel,
  focusDuplicatedNodes,
  runKindOutcome,
  commitKindName,
  useShowVersionChanges: () => useCanvasPreferencesStore((state) => state.showVersionChanges),
  useTextLock: useElementTextLock,
  useStoredTab: useStoredTabPreference,
  selectEdge: (edgeId) => useCanvasSelectionStore.getState().setSelectedEdgeId(edgeId),
};

/** The editor's element panel: live-session warnings and locks, and the plugins' sections. */
export function EditorPanelExtensions({ children }: { children: ReactNode }) {
  return (
    <PanelExtensionsContext.Provider value={EDITOR_EXTENSIONS}>
      <EditorPanelStore>
        <EditorPanelLayout>{children}</EditorPanelLayout>
      </EditorPanelStore>
    </PanelExtensionsContext.Provider>
  );
}
