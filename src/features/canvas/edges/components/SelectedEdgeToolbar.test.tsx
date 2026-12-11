import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { useCanvasSelectionStore } from "@/features/canvas/hooks/useCanvasSelectionStore";
import { SelectedEdgeToolbar } from "./SelectedEdgeToolbar";

const drawn = vi.fn();
vi.mock("./EdgeToolbar", () => ({
  EdgeToolbar: (props: { onDelete: () => void; centered?: boolean }) => {
    drawn(props);
    return <div data-testid="edge-toolbar" />;
  },
}));

const toolbar = (id: string) => (
  <SelectedEdgeToolbar connectionId={id} anchor={{ x: 0, y: 0 }} canReset={false} />
);

afterEach(() => {
  drawn.mockClear();
  useCanvasSelectionStore.getState().clearSelection();
});

describe("SelectedEdgeToolbar", () => {
  it("draws for a lone selected edge", () => {
    useCanvasSelectionStore.getState().setSelectedEdgeIds(new Set(["e1"]));
    const { queryAllByTestId } = render(toolbar("e1"));
    expect(queryAllByTestId("edge-toolbar")).toHaveLength(1);
  });

  it("with several edges selected, only the primary draws it", () => {
    useCanvasSelectionStore.getState().setSelectedEdgeIds(new Set(["e1", "e2", "e3"]));
    const { queryAllByTestId } = render(
      <>
        {toolbar("e1")}
        {toolbar("e2")}
        {toolbar("e3")}
      </>,
    );
    expect(queryAllByTestId("edge-toolbar")).toHaveLength(1);
  });
});

describe("SelectedEdgeToolbar placement", () => {
  it("is centred on the canvas when several edges are selected, not by one edge", () => {
    useCanvasSelectionStore.getState().setSelectedEdgeIds(new Set(["e1", "e2"]));
    render(toolbar("e1"));
    expect(drawn.mock.calls[drawn.mock.calls.length - 1]?.[0].centered).toBe(true);
  });

  it("stays by its edge when one is selected", () => {
    useCanvasSelectionStore.getState().setSelectedEdgeIds(new Set(["e1"]));
    render(toolbar("e1"));
    expect(drawn.mock.calls[drawn.mock.calls.length - 1]?.[0].centered).toBe(false);
  });
});
