import { kvGetItem, kvSetItem } from "@/infrastructure/persistence/kvStorage";
import type { LegendMemory, LegendMemorySurface } from "../legendMemory";

const storageKey = (surface: LegendMemorySurface) => `structura.viewer.legend.${surface}`;

/**
 * The app's legend memory: the choice lives in the preferences store, as it always has. Private
 * mode or blocked storage: the choice then lasts for this session only.
 */
export const kvLegendMemory: LegendMemory = {
  read(surface) {
    const value = kvGetItem(storageKey(surface));
    return value === "collapsed" ? true : value === "open" ? false : null;
  },
  write(surface, collapsed) {
    kvSetItem(storageKey(surface), collapsed ? "collapsed" : "open");
  },
};
