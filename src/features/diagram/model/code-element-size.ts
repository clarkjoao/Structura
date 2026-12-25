/**
 * The size a code-level element (C4 Level 4) draws at. A leaf module so the descriptor, the layout
 * reader, the preview and the seeds agree on one number: the height follows the member count, the
 * way a class box grows a line per member.
 */
export const CODE_ELEMENT_W = 240;
/** Kind badge + name, the divider and the padding: everything that is not a member row. */
export const CODE_ELEMENT_FIXED_H = 52;
export const CODE_ELEMENT_ROW_H = 20;

/** The height the element draws at for a given member count. */
export function codeElementHeightFor(memberCount: number): number {
  return CODE_ELEMENT_FIXED_H + Math.max(0, memberCount) * CODE_ELEMENT_ROW_H;
}
