import type { ReactFlowInstance } from "@xyflow/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@/features/elements/bootstrap";
import { useDiagramStore } from "@/features/diagram";
import { duplicateSelection } from "../utils/duplicateSelection";
import { useCanvasSelectionStore } from "../hooks/useCanvasSelectionStore";
import { focusDuplicatedNodes } from "./focusDuplicatedNodes";

function flowAt(zoom: number) {
  const setCenter = vi.fn();
  const setViewport = vi.fn();
  const flow = {
    setNodes: vi.fn(),
    getViewport: () => ({ x: 0, y: 0, zoom }),
    setCenter,
    setViewport,
  } as unknown as ReactFlowInstance;
  return { flow, setCenter, setViewport };
}

describe("focusDuplicatedNodes", () => {
  beforeEach(() => {
    const store = useDiagramStore.getState();
    store.openDiagram(store.addDiagram("Dup", "context").id);
  });
  afterEach(() => useCanvasSelectionStore.getState().clearSelection());

  it("selects the copied group alone and sends the viewport to where the copy sits", () => {
    const s = useDiagramStore.getState();
    const panel = s.addComponent("panel", "Zone", null, { x: 100, y: 100 });
    const child = s.addComponent("container", "A", panel.id, { x: 40, y: 40 });
    s.updateNodeLayout(panel.id, { x: 100, y: 100 }, { width: 400, height: 300 });
    const diagram =
      useDiagramStore.getState().diagrams[useDiagramStore.getState().activeDiagramId!];
    const newIds = duplicateSelection({
      diagram,
      nodes: [{ id: panel.id, position: { x: 0, y: 0 }, data: {} }],
      copyToClipboard: s.copyToClipboard,
      pasteFromClipboard: s.pasteFromClipboard,
    });
    expect(newIds).toHaveLength(2);

    const { flow, setCenter } = flowAt(0.6);
    focusDuplicatedNodes(flow, newIds);

    const selected = [...useCanvasSelectionStore.getState().selectedNodeIds];
    expect(selected).toHaveLength(1);
    expect(selected).not.toContain(child.id);
    // The copy is at x 540 (right of the original), 400 × 300: its centre, at the current zoom.
    expect(setCenter).toHaveBeenCalledWith(740, 250, expect.objectContaining({ zoom: 0.6 }));
    // React Flow's own `selected` is not written: the store is the only source.
    expect(flow.setNodes).not.toHaveBeenCalled();
  });

  it("frames the copy like a search does, whatever the zoom was", () => {
    const canvas = document.createElement("div");
    canvas.className = "react-flow";
    Object.defineProperty(canvas, "clientWidth", { value: 1000 });
    Object.defineProperty(canvas, "clientHeight", { value: 800 });
    document.body.append(canvas);
    const s = useDiagramStore.getState();
    const panel = s.addComponent("panel", "Zone", null, { x: 100, y: 100 });
    s.updateNodeLayout(panel.id, { x: 100, y: 100 }, { width: 400, height: 300 });
    const diagram =
      useDiagramStore.getState().diagrams[useDiagramStore.getState().activeDiagramId!];
    const newIds = duplicateSelection({
      diagram,
      nodes: [{ id: panel.id, position: { x: 0, y: 0 }, data: {} }],
      copyToClipboard: s.copyToClipboard,
      pasteFromClipboard: s.pasteFromClipboard,
    });
    for (const zoom of [0.2, 2.5]) {
      const { flow, setViewport } = flowAt(zoom);
      focusDuplicatedNodes(flow, newIds);
      const viewport = setViewport.mock.calls[0]?.[0] as { zoom: number };
      expect(viewport.zoom).toBeLessThanOrEqual(1);
      expect(viewport.zoom).toBeGreaterThan(0.1);
    }
    canvas.remove();
  });
});
