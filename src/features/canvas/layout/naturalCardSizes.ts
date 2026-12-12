import { isCardExpanded } from "../nodes/CardNode/expandedCards";

/** Marks the element of a card that carries its laid-out floor (`CardNode`). */
export const CARD_ROOT_ATTRIBUTE = "data-card-root";

/**
 * What each card on the canvas takes when nothing holds it open: its content's size, with the
 * laid-out floor (`laidOutMinHeight`) taken off while it is read.
 *
 * A card stores the height it was laid out with and declares it as its `minHeight`, so the size
 * React Flow measures is never below it — a height that was overestimated (a seed, an import, a
 * description that has since been shortened) stays as empty space under the text, and every
 * arrangement keeps it because a stored size wins over a measured one. Arranging reads the
 * content's own size here instead, and writes it back, so the card is as tall as what it holds.
 *
 * A card drawn expanded (selected, highlighted) is skipped: that size is a passing state.
 */
export function naturalCardSizes(root: ParentNode): Map<string, { width: number; height: number }> {
  const sizes = new Map<string, { width: number; height: number }>();
  for (const card of root.querySelectorAll<HTMLElement>(`[${CARD_ROOT_ATTRIBUTE}]`)) {
    const id = card.closest<HTMLElement>(".react-flow__node")?.dataset.id;
    if (!id || isCardExpanded(id)) continue;
    const floor = card.style.minHeight;
    card.style.minHeight = "";
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    card.style.minHeight = floor;
    if (width > 0 && height > 0) sizes.set(id, { width, height });
  }
  return sizes;
}
