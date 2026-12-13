import { parsePairing } from "./protocol";

/**
 * The pairing the user opened Structura with (`?agent=<port>.<token>`, ADR-0016). Read once and
 * removed from the address bar, so the token is neither bookmarked nor shared by a copied link.
 */
export function takePairingFromUrl(): { port: number; token: string } | null {
  const url = new URL(window.location.href);
  const value = url.searchParams.get("agent");
  if (value === null) return null;
  url.searchParams.delete("agent");
  window.history.replaceState(window.history.state, "", url.toString());
  return parsePairing(value);
}

/** The only address the tab connects to: loopback, never a host from the URL. */
export const bridgeAddress = (port: number) => `ws://127.0.0.1:${port}`;
