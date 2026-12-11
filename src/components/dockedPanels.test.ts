import { describe, expect, it, vi } from "vitest";
import { openDockedPanel, registerDockedPanelCloser } from "./dockedPanels";

describe("dockedPanels", () => {
  it("closes every other panel and not the one being opened", () => {
    const inspector = vi.fn();
    const flows = vi.fn();
    const document = vi.fn();
    const off = [
      registerDockedPanelCloser("inspector", inspector),
      registerDockedPanelCloser("flows", flows),
      registerDockedPanelCloser("document", document),
    ];
    openDockedPanel("flows");
    expect(inspector).toHaveBeenCalledWith("flows");
    expect(document).toHaveBeenCalledWith("flows");
    expect(flows).not.toHaveBeenCalled();
    off.forEach((unregister) => unregister());
  });

  it("does not call a closer that was unregistered", () => {
    const flows = vi.fn();
    const off = registerDockedPanelCloser("flows", flows);
    off();
    openDockedPanel("document");
    expect(flows).not.toHaveBeenCalled();
  });
});
