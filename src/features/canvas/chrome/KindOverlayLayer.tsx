import { ViewportPortal } from "@xyflow/react";
import { useDiagramStore } from "@/features/diagram/store/diagram.store";
import { kindOverlayFor } from "@/features/diagram-kinds/overlay";
import { KindOverlayView } from "./KindOverlayView";
import { runKindOutcome } from "./kindElementActions";

/**
 * The active diagram's kind overlay on the editor canvas; `editable` lets the
 * author rename and move phases on the band (spec guided-direct-editing).
 */
export function KindOverlayLayer({
  onSelectElement,
  editable = false,
}: {
  onSelectElement: (id: string) => void;
  editable?: boolean;
}) {
  const overlay = useDiagramStore((state) =>
    kindOverlayFor(state.activeDiagramId ? state.diagrams[state.activeDiagramId] : null),
  );
  if (!overlay) return null;
  return (
    <ViewportPortal>
      <KindOverlayView
        overlay={overlay}
        onSelectElement={onSelectElement}
        {...(editable && { onRun: runKindOutcome })}
      />
    </ViewportPortal>
  );
}
