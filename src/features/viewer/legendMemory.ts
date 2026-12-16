import { createContext, useContext } from "react";

/** Where the viewer is shown: a shared link starts the legend open, an embed collapsed. */
export type LegendMemorySurface = "share" | "embed";

/**
 * What a host lets the viewer remember between visits: whether the reader collapsed the legend.
 * The viewer owns no storage (ADR-0020); the default remembers nothing, and a host that wants the
 * choice kept provides one.
 */
export interface LegendMemory {
  /** The reader's remembered choice, or null when there is none. */
  read(surface: LegendMemorySurface): boolean | null;
  write(surface: LegendMemorySurface, collapsed: boolean): void;
}

export const NO_LEGEND_MEMORY: LegendMemory = { read: () => null, write: () => {} };

export const LegendMemoryContext = createContext<LegendMemory>(NO_LEGEND_MEMORY);

export const useLegendMemory = (): LegendMemory => useContext(LegendMemoryContext);
