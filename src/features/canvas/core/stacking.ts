/**
 * Stacking inside the viewport: containers < edges and their labels < cards.
 *
 * React Flow renders the label layer after the edges and before the nodes, and none of the
 * three is a stacking context of its own, so every label competes with every node by
 * `zIndex`. Cards and containers declare small numbers (-1, 0, 1, 2) and React Flow adds one
 * per level of nesting, which left a nested panel above the labels: it tinted and blurred them.
 * Lifting the cards, and the labels with them, leaves room below for any nesting depth and for
 * the 1000 React Flow adds to a selected node, so selecting a panel does not cover them either.
 */
export const CARD_LAYER = 2000;

/** Edge labels and edge overlays: level with a card, so DOM order keeps the card on top. */
export const EDGE_LABEL_Z_INDEX = CARD_LAYER + 1;

/** Collaborators' cursors: above every card, selected ones included. */
export const CURSOR_Z_INDEX = CARD_LAYER * 2;

/**
 * The z a node is rendered with. Levels from 1 up are cards and move to their layer; 0 and
 * below (panels, API groups, dividers, the legend) stay. Monotonic, so the order "bring to
 * front" and "send to back" persist is unchanged.
 */
export function stackingZIndex(level: number): number {
  return level >= 1 ? level + CARD_LAYER : level;
}
