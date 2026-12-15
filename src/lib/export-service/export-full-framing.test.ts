import { describe, expect, it, vi } from "vitest";
import type { Node, Rect } from "@xyflow/react";
import {
  computeFullBounds,
  fullDiagramFrame,
  withEdgeLabelsAtDiagramScale,
} from "./export-full-framing";

describe("full-diagram framing", () => {
  it("asks React Flow for the bounds by node id, so nested nodes count where they are drawn", () => {
    const getNodesBounds = vi.fn((): Rect => ({ x: 100, y: 50, width: 900, height: 400 }));
    const nodes: Node[] = [
      { id: "vpc", position: { x: 100, y: 50 }, data: {} },
      // Relative to its panel: reading this as absolute is what mis-framed nested diagrams.
      { id: "lambda", position: { x: 20, y: 30 }, parentId: "vpc", data: {} },
      { id: "hidden", position: { x: 9999, y: 9999 }, hidden: true, data: {} },
    ];
    const instance = { getNodes: () => nodes, getNodesBounds };
    expect(computeFullBounds(instance)).toEqual({ x: 100, y: 50, width: 900, height: 400 });
    expect(getNodesBounds).toHaveBeenCalledWith(["vpc", "lambda"]);
  });

  it("counts the kind overlay: the phase band above the lanes is inside the frame", () => {
    const nodes: Node[] = [{ id: "lane", position: { x: 0, y: 0 }, data: {} }];
    const instance = {
      getNodes: () => nodes,
      getNodesBounds: (): Rect => ({ x: 0, y: 0, width: 900, height: 400 }),
    };
    // Band 36 deep, 12 above the lanes: its top is at y -48, outside what React Flow knows.
    const overlay = {
      axis: "x" as const,
      at: -48,
      depth: 36,
      segments: [{ id: "p", label: "Pivô", from: 100, to: 800 }],
      separators: [],
    };
    expect(computeFullBounds(instance, overlay)).toEqual({ x: 0, y: -48, width: 900, height: 448 });
    expect(computeFullBounds(instance, null)).toEqual({ x: 0, y: 0, width: 900, height: 400 });
  });

  it("falls back to a default frame for an empty diagram", () => {
    const getNodesBounds = vi.fn((): Rect => ({ x: 0, y: 0, width: 0, height: 0 }));
    const instance = { getNodes: (): Node[] => [], getNodesBounds };
    expect(computeFullBounds(instance)).toEqual({ x: 0, y: 0, width: 800, height: 600 });
    expect(getNodesBounds).not.toHaveBeenCalled();
  });

  it("draws the diagram at its natural size with padding, wherever it sits", () => {
    const frame = fullDiagramFrame(
      { x: 100, y: 50, width: 900, height: 400 },
      { maxWidth: 4096, maxHeight: 4096 },
    );
    expect(frame).toEqual({
      width: 980,
      height: 480,
      zoom: 1,
      transform: "translate(-60px, -10px) scale(1)",
    });
  });

  it("shrinks a large diagram to fit the limits, keeping its proportions", () => {
    const frame = fullDiagramFrame(
      { x: -200, y: 0, width: 7920, height: 1920 },
      { maxWidth: 2000, maxHeight: 2000 },
    );
    expect(frame.zoom).toBe(0.25);
    expect(frame.width).toBe(2000);
    expect(frame.height).toBe(500);
    expect(frame.transform).toBe("translate(60px, 10px) scale(0.25)");
  });
});

describe("edge labels in a full-diagram capture", () => {
  function viewportWithLabels(scale: string, collapsed: string) {
    const viewport = document.createElement("div");
    const labels = document.createElement("div");
    labels.style.setProperty("--edge-label-scale", scale);
    labels.dataset.labelsCollapsed = collapsed;
    viewport.appendChild(labels);
    return { viewport, labels };
  }

  it("draws them at the diagram's scale and shown, then puts the screen's back", async () => {
    // Zoomed far out: on screen the labels counter-scale ×4 and are hidden.
    const { viewport, labels } = viewportWithLabels("4", "true");
    const during = await withEdgeLabelsAtDiagramScale(viewport, async () => ({
      scale: labels.style.getPropertyValue("--edge-label-scale"),
      collapsed: labels.dataset.labelsCollapsed,
    }));
    expect(during).toEqual({ scale: "1", collapsed: "false" });
    expect(labels.style.getPropertyValue("--edge-label-scale")).toBe("4");
    expect(labels.dataset.labelsCollapsed).toBe("true");
  });

  it("puts them back when the capture fails", async () => {
    const { viewport, labels } = viewportWithLabels("2", "false");
    await expect(
      withEdgeLabelsAtDiagramScale(viewport, () => Promise.reject(new Error("boom"))),
    ).rejects.toThrow("boom");
    expect(labels.style.getPropertyValue("--edge-label-scale")).toBe("2");
  });
});
