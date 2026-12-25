import { useShallow } from "zustand/react/shallow";
import { useDiagramStore } from "../diagram.store";

/** Every ADR, oldest first (by sequence number). */
export const useAllAdrs = () =>
  useDiagramStore(useShallow((s) => Object.values(s.adrs).sort((a, b) => a.number - b.number)));
