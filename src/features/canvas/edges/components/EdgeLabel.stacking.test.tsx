import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import "@/features/elements/bootstrap";
import { allElements } from "@/features/elements/element.registry";
import { EdgeLabelPortalProvider, useEdgeLabelPortalContainer } from "../EdgeLabelPortal";
import { EDGE_LABEL_Z_INDEX, stackingZIndex } from "../../core/stacking";
import { EdgeLabel } from "./EdgeLabel";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

function Host() {
  const container = useEdgeLabelPortalContainer();
  return (
    <div data-testid="host" ref={(mount) => mount && container && mount.appendChild(container)} />
  );
}

/**
 * Audit D1: an edge label drawn over a card took the card's click, so a Shift-click
 * aimed at the card selected the edge and cleared the node selection. Labels never sit
 * above cards; React Flow renders the label layer before the node layer, so an equal
 * `zIndex` already puts the card on top (checked in a real browser).
 *
 * And a label must sit above every container, however deeply nested: React Flow adds one
 * level per nesting, and a panel above the label tints and blurs it.
 */
describe("edge label stacking", () => {
  const defaultLevels = () =>
    allElements()
      .map((element) => element.canvas?.zIndex)
      .filter((z): z is number => typeof z === "number");

  it("is not above any card-like element's default stacking", () => {
    const cards = defaultLevels().filter((z) => z >= 1);
    expect(cards.length).toBeGreaterThan(0);
    for (const z of cards) expect(EDGE_LABEL_Z_INDEX).toBeLessThanOrEqual(stackingZIndex(z));
  });

  it("is above containers nested far deeper than a diagram goes", () => {
    const containers = defaultLevels().filter((z) => z < 1);
    expect(containers.length).toBeGreaterThan(0);
    const NESTING = 50;
    for (const z of containers) {
      expect(stackingZIndex(z) + NESTING).toBeLessThan(EDGE_LABEL_Z_INDEX);
    }
  });

  it("is above a selected container, which React Flow lifts by 1000", () => {
    const SELECTED_ELEVATION = 1000;
    for (const z of defaultLevels().filter((level) => level < 1)) {
      expect(stackingZIndex(z) + SELECTED_ELEVATION + 50).toBeLessThan(EDGE_LABEL_Z_INDEX);
    }
  });

  it("keeps the order bring-to-front and send-to-back persist", () => {
    const levels = [-3, -1, 0, 1, 2, 7];
    const rendered = levels.map(stackingZIndex);
    expect(rendered).toEqual([...rendered].sort((x, y) => x - y));
    expect(new Set(rendered).size).toBe(levels.length);
  });

  function renderLabel(canDrag: boolean) {
    return render(
      <EdgeLabelPortalProvider>
        <Host />
        <EdgeLabel
          labelPoint={{ x: 10, y: 20 }}
          label="calls"
          isHighlighted={false}
          dragPath={null}
          labelPosition={0.5}
          connectionId="c1"
          canDrag={canDrag}
          onDragStart={() => {}}
          onDragMove={() => {}}
          onDragEnd={() => {}}
        />
      </EdgeLabelPortalProvider>,
    );
  }

  it("renders the label with that stacking", () => {
    const { container } = renderLabel(false);
    const label = container.querySelector<HTMLElement>("[data-edge-label]");
    expect(label).not.toBeNull();
    expect(label!.style.zIndex).toBe(String(EDGE_LABEL_Z_INDEX));
    expect(label!.className).not.toMatch(/\bz-\[/);
    expect(label!.className).not.toContain("cursor-grab");
  });

  it("keeps the same stacking when the label can be dragged, with a grab cursor", () => {
    const { container } = renderLabel(true);
    const label = container.querySelector<HTMLElement>("[data-edge-label]");
    expect(label!.style.zIndex).toBe(String(EDGE_LABEL_Z_INDEX));
    expect(label!.className).toContain("cursor-grab");
  });
});
