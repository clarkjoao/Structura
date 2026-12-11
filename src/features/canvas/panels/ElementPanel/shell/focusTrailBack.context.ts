import { createContext, useContext } from "react";

/** Goes back along the focus trail; null where the panel is not on the canvas. */
export const FocusTrailBackContext = createContext<(() => void) | null>(null);

export function useFocusTrailBack(): (() => void) | null {
  return useContext(FocusTrailBackContext);
}
