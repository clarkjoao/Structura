import type { AdrInput, AdrLink, AdrRecord } from "../../model/adr.types";
import { isAdrStatus } from "../../model/adr.types";
import { generateId } from "../../utils/generate-id";
import type { AppState } from "../store.types";

function cleanLinks(links: AdrLink[] | undefined): AdrLink[] {
  const seen = new Set<string>();
  const out: AdrLink[] = [];
  for (const link of links ?? []) {
    if (!link.diagramId) continue;
    const key = `${link.diagramId}\u0000${link.componentId ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(link.componentId ? { ...link } : { diagramId: link.diagramId });
  }
  return out;
}

/**
 * Workspace-level architecture decision records. Like the service registry and the
 * user templates they are not part of a diagram's undo snapshot, so these actions
 * write no history (classified in history-coverage.guard.test.ts). Links to
 * diagrams and components are plain ids that are never validated on write and are
 * resolved leniently on read, so deleting a diagram cannot break a record.
 */
export function adrsSlice(set: (fn: (state: AppState) => void) => void, get: () => AppState) {
  return {
    adrs: {},

    addAdr: (input: AdrInput = {}): AdrRecord => {
      const now = Date.now();
      const number = Object.values(get().adrs).reduce((max, a) => Math.max(max, a.number), 0) + 1;
      const record: AdrRecord = {
        id: generateId("adr"),
        number,
        title: input.title ?? "",
        status: isAdrStatus(input.status) ? input.status : "proposed",
        context: input.context ?? "",
        decision: input.decision ?? "",
        consequences: input.consequences ?? "",
        links: cleanLinks(input.links),
        createdAt: now,
        updatedAt: now,
      };
      set((state) => {
        state.adrs[record.id] = record;
      });
      return record;
    },

    updateAdr: (id: string, patch: AdrInput): void => {
      set((state) => {
        const adr = state.adrs[id];
        if (!adr) return;
        if (patch.title !== undefined) adr.title = patch.title;
        if (patch.status !== undefined && isAdrStatus(patch.status)) adr.status = patch.status;
        if (patch.context !== undefined) adr.context = patch.context;
        if (patch.decision !== undefined) adr.decision = patch.decision;
        if (patch.consequences !== undefined) adr.consequences = patch.consequences;
        if (patch.links !== undefined) adr.links = cleanLinks(patch.links);
        adr.updatedAt = Date.now();
      });
    },

    deleteAdr: (id: string): void => {
      set((state) => {
        delete state.adrs[id];
      });
    },
  };
}
