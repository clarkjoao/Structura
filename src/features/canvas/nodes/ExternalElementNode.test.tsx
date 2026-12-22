import { render, screen } from "@testing-library/react";
import { ReactFlowProvider } from "@xyflow/react";
import type { ComponentProps } from "react";
import { describe, expect, it } from "vitest";
import ExternalElementNode from "./ExternalElementNode";

type Props = ComponentProps<typeof ExternalElementNode>;

function renderNode(referenceStatus?: "ok" | "missing-diagram" | "missing-element") {
  const props = {
    id: "n",
    data: {
      elementId: "n",
      name: "Billing",
      referenceDiagramId: "d1",
      referenceStatus,
      isSelected: false,
    },
    selected: false,
  } as unknown as Props;
  return render(
    <ReactFlowProvider>
      <ExternalElementNode {...props} />
    </ReactFlowProvider>,
  );
}

describe("ExternalElementNode broken reference", () => {
  it("shows no alert for a healthy reference", () => {
    renderNode("ok");
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("shows no alert when status is unknown (reader)", () => {
    renderNode(undefined);
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("alerts and hides navigation for a deleted diagram", () => {
    renderNode("missing-diagram");
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("alerts for a deleted element but keeps navigation", () => {
    renderNode("missing-element");
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getAllByRole("button").length).toBeGreaterThan(0);
  });
});
