import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ExportModal } from "./ExportModal";

const baseProps = {
  open: true,
  onOpenChange: vi.fn(),
  hasFlows: true,
  onExport: vi.fn(),
  onCopyDrawio: vi.fn(),
  onCopyJson: vi.fn(),
  copiedClipboardKind: null,
};

describe("ExportModal flow animation", () => {
  it("is absent without flows", () => {
    render(<ExportModal {...baseProps} hasFlows={false} />);
    expect(screen.queryByTestId("export-flow-animation")).toBeNull();
  });

  it("exports the chosen flow and closes when the animation was delivered", async () => {
    const onExportFlowAnimation = vi.fn().mockResolvedValue(true);
    const onOpenChange = vi.fn();
    render(
      <ExportModal
        {...baseProps}
        onOpenChange={onOpenChange}
        flowOptions={[
          { id: "f1", name: "Login" },
          { id: "f2", name: "Checkout" },
        ]}
        onExportFlowAnimation={onExportFlowAnimation}
      />,
    );
    fireEvent.change(screen.getByTestId("export-flow-animation-flow"), { target: { value: "f2" } });
    fireEvent.click(screen.getByTestId("export-flow-animation-button"));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onExportFlowAnimation).toHaveBeenCalledWith("f2", expect.any(Function));
  });
});
