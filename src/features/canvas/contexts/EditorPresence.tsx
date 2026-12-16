import type { ReactNode } from "react";
import { useCollabHighlight } from "@/features/collaboration/hooks/useCollabHighlight";
import { useIsCollabGuest } from "@/features/collaboration/hooks/useIsCollabGuest";
import { useIsNodeLocked, usePeerOnNode } from "../hooks/usePeerOnNode";
import {
  GuestProvider,
  NodePresenceProvider,
  PresenceHighlightProvider,
  type NodePresence,
} from "./PresenceHighlightContext";

const EDITOR_NODE_PRESENCE: NodePresence = { usePeerOnNode, useIsNodeLocked };

/**
 * The editor's presence: collaborators' rings and names, and whether this participant is a guest,
 * both read from the live session. The read-only viewer provides neither (ADR-0020).
 */
export function EditorPresence({ children }: { children: ReactNode }) {
  return (
    <PresenceHighlightProvider value={useCollabHighlight}>
      <GuestProvider value={useIsCollabGuest}>
        <NodePresenceProvider value={EDITOR_NODE_PRESENCE}>{children}</NodePresenceProvider>
      </GuestProvider>
    </PresenceHighlightProvider>
  );
}
