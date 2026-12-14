import i18n from "@/infrastructure/i18n/i18n";
import { useDiagramStore } from "@/features/diagram/store/diagram.store";
import { useLLMStore } from "@/features/llm";
import { effectiveReview, useAgentReviewPolicy } from "@/features/host-api/review-policy";
import type { ReviewMode } from "./protocol";

/**
 * What an agent drew, offered for review (ADR-0018): `diagrams.render` applies as always, then —
 * when the effective mode is `propose` — the elements it added are marked on the canvas with Keep
 * and Discard, through the same pending-suggestion mechanism a plugin's chat reply uses.
 */

/** What a render added to a diagram. */
export interface AddedIds {
  components: string[];
  connections: string[];
  flows: string[];
}

export type IdSets = { [K in keyof AddedIds]: ReadonlySet<string> };

/** The mode a render runs in: the user's setting wins over what the caller asked. */
export function reviewModeFor(requested: ReviewMode | undefined): ReviewMode {
  return effectiveReview(requested, useAgentReviewPolicy.getState().requireReview);
}

/** The ids a diagram holds now, to tell later what a render added. */
export function idsOf(diagramId: string): IdSets {
  const snapshot = useDiagramStore.getState().diagrams[diagramId]?.snapshot;
  return {
    components: new Set(Object.keys(snapshot?.components ?? {})),
    connections: new Set(Object.keys(snapshot?.connections ?? {})),
    flows: new Set(Object.keys(snapshot?.flows ?? {})),
  };
}

/** What a diagram holds now that it did not hold in `before`. */
export function idsAddedSince(diagramId: string, before: IdSets): AddedIds {
  const now = idsOf(diagramId);
  const added = (key: keyof AddedIds) => [...now[key]].filter((id) => !before[key].has(id));
  return {
    components: added("components"),
    connections: added("connections"),
    flows: added("flows"),
  };
}

/**
 * Leaves `added` on `diagram` as a proposal and returns its id, or undefined when nothing was
 * added. Keep leaves it as it is. Discard removes exactly what was added, as one undo step: the
 * elements and connections it still finds, and the flows. What the user has drawn since stays.
 */
export function proposeAdded(
  diagram: { id: string; name: string },
  added: AddedIds,
): { suggestionId: string } | undefined {
  if (added.components.length === 0 && added.connections.length === 0 && added.flows.length === 0) {
    return undefined;
  }
  const suggestionId = useLLMStore.getState().addProposal({
    componentIds: added.components,
    connectionIds: added.connections,
    title: i18n.t("agentBridge.proposal.title", { name: diagram.name }),
    discard: () => {
      const state = useDiagramStore.getState();
      const snapshot = state.diagrams[diagram.id]?.snapshot;
      if (!snapshot) return;
      const remove = added.components.filter((id) => id in snapshot.components);
      const disconnect = added.connections.filter((id) => id in snapshot.connections);
      const flows = added.flows.filter((id) => id in snapshot.flows);
      if (remove.length + disconnect.length + flows.length === 0) return;
      state.applyKindEdit(
        { remove, disconnect, ...(flows.length > 0 ? { flows: { remove: flows } } : {}) },
        { diagramId: diagram.id },
      );
    },
  });
  return { suggestionId };
}
