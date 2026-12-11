import { afterEach, describe, expect, it } from "vitest";
import { openDockedPanel, registerDockedPanelCloser } from "@/components/dockedPanels";
import {
  getOpenPaneId,
  resetDocumentPaneForTests,
  setOpenPaneId,
} from "@/features/plugins/components/document-pane-state";
import { useCanvasPreferencesStore } from "./canvas-preferences.store";

const inspector = () => useCanvasPreferencesStore.getState();

afterEach(() => {
  resetDocumentPaneForTests();
  inspector().setElementPanelCollapsed(false);
  resetDocumentPaneForTests();
});

describe("docked panels, one at a time", () => {
  it("opening a document pane folds the inspector", () => {
    inspector().setElementPanelCollapsed(false);
    setOpenPaneId("pane-a");
    expect(getOpenPaneId()).toBe("pane-a");
    expect(inspector().elementPanelCollapsed).toBe(true);
  });

  it("unfolding the inspector closes the document pane", () => {
    setOpenPaneId("pane-a");
    inspector().setElementPanelCollapsed(false);
    expect(getOpenPaneId()).toBeNull();
    expect(inspector().elementPanelCollapsed).toBe(false);
  });

  it("closing a pane does not touch the inspector", () => {
    inspector().setElementPanelCollapsed(false);
    setOpenPaneId(null);
    expect(inspector().elementPanelCollapsed).toBe(false);
  });

  it("opening the flows panel closes a pane but leaves the inspector preference alone", () => {
    let flowsOpen = true;
    const off = registerDockedPanelCloser("flows", () => {
      flowsOpen = false;
    });
    setOpenPaneId("pane-a");
    expect(flowsOpen).toBe(false);
    flowsOpen = true;
    inspector().setElementPanelCollapsed(false);
    expect(flowsOpen).toBe(false);

    setOpenPaneId("pane-b");
    inspector().setElementPanelCollapsed(false);
    openDockedPanel("flows");
    expect(getOpenPaneId()).toBeNull();
    expect(inspector().elementPanelCollapsed).toBe(false);
    off();
  });
});
