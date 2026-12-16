import { useCanvasPreferencesStore } from "../preferences";
import { useReferencesTabStore } from "./referencesTab.store";

/** Opens the inspector, unfolded, on the tab with this element's references. */
export function requestReferencesTab(componentId: string): void {
  const preferences = useCanvasPreferencesStore.getState();
  if (preferences.elementPanelCollapsed) preferences.setElementPanelCollapsed(false);
  useReferencesTabStore.setState({ requestedFor: componentId });
}
