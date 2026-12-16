import type { ComponentProps } from "react";
import { useActiveDiagram } from "@/features/diagram/store";
import FlowReadingRail from "./FlowReadingRail";

/**
 * The reading rail in the editor: the diagram it reads is the active one in the editor's store.
 * The rail itself reads no store (ADR-0020), so the read-only viewer can mount it with the diagram
 * that arrived in a link.
 */
export function EditorFlowReadingRail(
  props: Omit<ComponentProps<typeof FlowReadingRail>, "diagram">,
) {
  return <FlowReadingRail {...props} diagram={useActiveDiagram()} />;
}
