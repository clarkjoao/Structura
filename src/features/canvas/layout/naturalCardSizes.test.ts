import { describe, expect, it } from "vitest";
import { CARD_ROOT_ATTRIBUTE, naturalCardSizes } from "./naturalCardSizes";

/** A card whose height is its content (110) unless a floor is set, as `minHeight` does. */
function canvasWithCard(id: string, floor: string) {
  const root = document.createElement("div");
  const node = document.createElement("div");
  node.className = "react-flow__node";
  node.dataset.id = id;
  const card = document.createElement("div");
  card.setAttribute(CARD_ROOT_ATTRIBUTE, "");
  card.style.minHeight = floor;
  Object.defineProperty(card, "offsetWidth", { get: () => 200 });
  Object.defineProperty(card, "offsetHeight", {
    get: () => Math.max(110, parseFloat(card.style.minHeight || "0")),
  });
  node.appendChild(card);
  root.appendChild(node);
  return { root, card };
}

describe("naturalCardSizes", () => {
  it("reads a card's content size without its stored floor, and puts the floor back", () => {
    const { root, card } = canvasWithCard("a", "176px");
    expect(naturalCardSizes(root).get("a")).toEqual({ width: 200, height: 110 });
    expect(card.style.minHeight).toBe("176px");
  });

  it("ignores anything that is not a card", () => {
    const root = document.createElement("div");
    root.innerHTML = '<div class="react-flow__node" data-id="x"><div></div></div>';
    expect(naturalCardSizes(root).size).toBe(0);
  });
});
