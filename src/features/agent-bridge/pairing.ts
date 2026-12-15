import {
  kvSessionGetItem,
  kvSessionRemoveItem,
  kvSessionSetItem,
} from "@/infrastructure/persistence/kvStorage";
import { formatPairing, parsePairing } from "./protocol";

/** Where the tab keeps its pairing: this tab's session only, gone when the tab closes. */
const PAIRING_KEY = "structura:agent-pairing";

/**
 * The pairing this tab was opened with (`?agent=<port>.<token>`, ADR-0016). Read from the address
 * bar and removed from it, so the token is neither bookmarked nor shared by a copied link, and
 * kept in the tab's session (ADR-0016 amendment) so a reload — or the dev server's hot reload —
 * reconnects instead of losing the agent. A link opened again replaces what the tab kept.
 */
export function takePairing(): { port: number; token: string } | null {
  const url = new URL(window.location.href);
  const value = url.searchParams.get("agent");
  if (value !== null) {
    url.searchParams.delete("agent");
    window.history.replaceState(window.history.state, "", url.toString());
    const pairing = parsePairing(value);
    if (pairing) kvSessionSetItem(PAIRING_KEY, formatPairing(pairing.port, pairing.token));
    return pairing;
  }
  return parsePairing(kvSessionGetItem(PAIRING_KEY));
}

/** Forgets the tab's pairing: the user disconnected, or the agent refused the token. */
export function forgetPairing(): void {
  kvSessionRemoveItem(PAIRING_KEY);
}

/** The only address the tab connects to: loopback, never a host from the URL. */
export const bridgeAddress = (port: number) => `ws://127.0.0.1:${port}`;
