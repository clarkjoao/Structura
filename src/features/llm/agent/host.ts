import type { DirectTransport } from "@/features/host-api/direct";

/**
 * What the chat's agent needs from the app (ADR-0018): the host API over the direct transport, and
 * the diagram open. Registered by the agent-bridge feature when the app starts, so the chat does
 * not import the bridge (which imports the chat for proposals). Without one — the embed, tests —
 * the chat takes its single-shot path.
 */
export interface ChatAgentHost {
  transport: DirectTransport;
  activeDiagram: () => { id: string; name: string } | null;
}

let host: ChatAgentHost | null = null;

export function setChatAgentHost(next: ChatAgentHost | null): void {
  host = next;
}

export function getChatAgentHost(): ChatAgentHost | null {
  return host;
}
