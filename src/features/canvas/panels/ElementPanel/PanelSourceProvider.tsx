import { useMemo, type ReactNode } from "react";
import type { Diagram } from "@/features/diagram";
import { PanelSourceContext } from "./panelSource";

/** Shows the panels a diagram that is not in the store, read-only unless told otherwise. */
export function PanelSourceProvider({
  diagram,
  readOnly = true,
  children,
}: {
  diagram: Diagram;
  readOnly?: boolean;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ diagram, readOnly }), [diagram, readOnly]);
  return <PanelSourceContext.Provider value={value}>{children}</PanelSourceContext.Provider>;
}
