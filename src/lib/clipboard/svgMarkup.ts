/**
 * Pulls the `<svg>…</svg>` out of pasted text, or null. Kept apart from the clipboard readers
 * because the canvas's SVG import needs only this, not the export service they reach.
 */

/**
 * Pull the first `<svg…</svg>` block out of plain text or HTML clipboard
 * payloads. Returns null for draw.io graphs and for text with no svg root.
 *
 * @example
 * extractSvgMarkup('<meta><svg viewBox="0 0 1 1"></svg>') // → '<svg …>'
 */
export function extractSvgMarkup(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed.includes("<mxGraphModel") || trimmed.includes("<mxfile")) return null;

  const match = trimmed.match(/<svg\b[^>]*>[\s\S]*?<\/svg>/i);
  return match?.[0] ?? null;
}
