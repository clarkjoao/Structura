import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render as renderBare } from "@testing-library/react";
import type { ReactElement } from "react";
import { EditorEdgeEditing } from "../editorEdgeEditing";
import { ReactFlowProvider } from "@xyflow/react";
import { useDiagramStore } from "@/features/diagram";
import { useCanvasSelectionStore } from "@/features/canvas/hooks/useCanvasSelectionStore";
import { SelectedEdgeToolbar } from "./SelectedEdgeToolbar";

/** These tests are about the editor: its edges edit the diagram in its store. */
const render = (ui: ReactElement) => renderBare(ui, { wrapper: EditorEdgeEditing });

const drawn = vi.fn();
vi.mock("./EdgeToolbar", () => ({
  EdgeToolbar: (props: {
    onDelete: () => void;
    centered?: boolean;
    markerStart?: string;
    markerEnd?: string;
    onMarkerStartChange?: (cap: string) => void;
    onMarkerEndChange?: (cap: string) => void;
  }) => {
    drawn(props);
    return <div data-testid="edge-toolbar" />;
  },
}));

const toolbar = (id: string) => (
  <ReactFlowProvider>
    <SelectedEdgeToolbar connectionId={id} anchor={{ x: 0, y: 0 }} canReset={false} />
  </ReactFlowProvider>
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

describe("SelectedEdgeToolbar arrowheads", () => {
  function seed() {
    const store = useDiagramStore.getState();
    const diagram = store.addDiagram("Flow", "container");
    store.openDiagram(diagram.id);
    const a = store.addComponent("system", "Consumer", null, { x: 0, y: 0 });
    const b = store.addComponent("system", "Kafka", null, { x: 300, y: 0 });
    const conn = store.addConnection(a.id, b.id, "reads")!;
    useCanvasSelectionStore.getState().setSelectedEdgeIds(new Set([conn.id]));
    const stored = () =>
      useDiagramStore.getState().diagrams[diagram.id].snapshot.connections[conn.id];
    return { conn, stored };
  }
  const last = () => drawn.mock.calls[drawn.mock.calls.length - 1]![0];

  it("shows the arrowheads the data flow draws, not only what the style stored", () => {
    const { conn } = seed();
    const { rerender } = render(toolbar(conn.id));
    expect([last().markerStart, last().markerEnd]).toEqual(["none", "arrowclosed"]);

    act(() => useDiagramStore.getState().updateConnection(conn.id, { direction: "backward" }));
    rerender(toolbar(conn.id));
    expect([last().markerStart, last().markerEnd]).toEqual(["arrowclosed", "none"]);
  });

  it("stores a pick that is one of the data flows as that flow, with nothing pinned", () => {
    const { conn, stored } = seed();
    render(toolbar(conn.id));
    act(() => last().onMarkerStartChange!("arrowclosed"));
    expect(stored().direction).toBe("bidirectional");
    expect(stored().style?.markerStart).toBeUndefined();
  });

  it("pins an arrowhead that no data flow draws on the style", () => {
    const { conn, stored } = seed();
    render(toolbar(conn.id));
    act(() => last().onMarkerEndChange!("arrow"));
    expect(stored().style).toMatchObject({ markerStart: "none", markerEnd: "arrow" });
  });
});
