/**
 * The inspector's column: its default, bounds and how a width is held to them. A module of its own
 * so the read-only viewer can size its column without importing the preferences store (ADR-0020).
 */
export const ELEMENT_PANEL_DEFAULT_WIDTH = 320;
export const ELEMENT_PANEL_MIN_WIDTH = 280;
export const ELEMENT_PANEL_MAX_WIDTH = 560;

export const clampElementPanelWidth = (width: number): number =>
  Math.min(ELEMENT_PANEL_MAX_WIDTH, Math.max(ELEMENT_PANEL_MIN_WIDTH, Math.round(width)));
