import { openDockedPanel, registerDockedPanelCloser } from "@/components/dockedPanels";

/** Which document pane is open: one at a time, shared by the toggles and the slot. */
let openPaneId: string | null = null;
const listeners = new Set<() => void>();
export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const getOpenPaneId = () => openPaneId;
function writeOpenPaneId(id: string | null) {
  openPaneId = id;
  listeners.forEach((listener) => listener());
}
export function setOpenPaneId(id: string | null) {
  writeOpenPaneId(id);
  // Only one docked panel is open at a time: opening a pane closes the inspector and flows.
  if (id !== null) openDockedPanel("document");
}
registerDockedPanelCloser("document", () => {
  if (openPaneId !== null) writeOpenPaneId(null);
});

/** Test-only: close any open pane between tests. */
export function resetDocumentPaneForTests() {
  setOpenPaneId(null);
}
