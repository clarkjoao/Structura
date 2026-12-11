/**
 * Which panels dock beside the canvas, and the rule that only one of them is open at a time.
 *
 * The inspector, the flows panel and the plugin document panes each own their own open state;
 * this module only coordinates them. An owner registers how to close its panel and calls
 * `openDockedPanel` where it opens it, which closes the others. The assistant chat is not a
 * docked panel and never takes part: it may sit beside any of them.
 */
export type DockedPanel = "inspector" | "flows" | "document";

/** Closes a panel. `openedBy` is the panel being opened, for owners that already yield to it. */
type Closer = (openedBy: DockedPanel) => void;

const closers = new Map<DockedPanel, Closer>();

/**
 * Registers how `panel` is closed; the returned function unregisters it. A closer must set its
 * own state directly and never call `openDockedPanel`.
 */
export function registerDockedPanelCloser(panel: DockedPanel, close: Closer): () => void {
  closers.set(panel, close);
  return () => {
    if (closers.get(panel) === close) closers.delete(panel);
  };
}

/** Marks `panel` as the open one: every other registered panel is closed. */
export function openDockedPanel(panel: DockedPanel): void {
  for (const [other, close] of [...closers]) {
    if (other !== panel) close(panel);
  }
}
