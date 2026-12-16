import { createContext, useContext } from "react";
import type { CollabUser } from "@/features/collaboration/types";

/** Who to show on an element of the canvas: a collaborator who has it selected or locked. */
export interface PresenceHighlight {
  color: string;
  userName: string;
  /** The peer holds the element's soft lock (moving or retyping it). */
  locked: boolean;
}

/** A hook: the same function for the life of its provider, called once per element. */
export type UsePresenceHighlight = (elementId: string | null) => PresenceHighlight | null;

/**
 * Where the canvas asks who else is on an element. The read-only viewer has no live session
 * (ADR-0020), so the default shows nobody and the canvas reaches no collaboration code; the
 * editor provides the live-session hook (`EditorPresence`).
 */
const PresenceHighlightContext = createContext<UsePresenceHighlight>(() => null);

export const PresenceHighlightProvider = PresenceHighlightContext.Provider;

export function usePresenceHighlight(elementId: string | null): PresenceHighlight | null {
  return useContext(PresenceHighlightContext)(elementId);
}

/** Whether this participant is a guest in a live session (it cannot change what the host owns). */
export type UseIsGuest = () => boolean;

/** The read-only viewer has no session, so nobody is a guest; the editor provides its own. */
const GuestContext = createContext<UseIsGuest>(() => false);

export const GuestProvider = GuestContext.Provider;

export function useIsGuest(): boolean {
  return useContext(GuestContext)();
}

/** A hooks pair, the same functions for the life of the provider, called once per node. */
export interface NodePresence {
  /** The peer to show on a node: whoever holds its soft lock, else whoever has it selected. */
  usePeerOnNode: (nodeId: string) => CollabUser | null;
  /** Whether a peer holds the node's soft lock, so it cannot be dragged or retyped here. */
  useIsNodeLocked: (nodeId: string) => boolean;
}

/** The read-only viewer has no session: nobody is on a node and nothing is locked. */
const NodePresenceContext = createContext<NodePresence>({
  usePeerOnNode: () => null,
  useIsNodeLocked: () => false,
});

export const NodePresenceProvider = NodePresenceContext.Provider;

export function usePeerOnNode(nodeId: string): CollabUser | null {
  return useContext(NodePresenceContext).usePeerOnNode(nodeId);
}

export function useIsNodeLocked(nodeId: string): boolean {
  return useContext(NodePresenceContext).useIsNodeLocked(nodeId);
}
