/**
 * Who may hand the embedded viewer a diagram (audit D4).
 *
 * Embedding from any site is the feature: a docs page, a wiki, a Docusaurus build
 * all point an iframe at `/viewer` and post the diagram in. So by default the
 * origin is open. What is closed is *who* inside the browser may post: only the
 * window that embeds the viewer. Another frame on the same page, a popup opener or
 * a script holding a reference to the window cannot replace the diagram on show.
 *
 * The payload itself is validated (`assertDiagram`) and its SVG sanitized on the
 * way in, and the viewer writes nothing to the reader's store, so an accepted
 * message can change what this frame draws and nothing else.
 *
 * A self-hosted build that is only embedded by known sites can close the origin
 * too, with `VITE_EMBED_ALLOWED_ORIGINS` (comma-separated, e.g.
 * `https://docs.example.com,https://wiki.example.com`).
 */

import { SCOPES, type Scope } from "@/features/host-api/protocol";

export interface EmbedMessageContext {
  /** The viewer's own window. */
  self: Window;
  /** `self.parent`; equal to `self` when the viewer is not in a frame. */
  parent: Window;
  /** Origins allowed to post; empty means any origin. */
  allowedOrigins: readonly string[];
}

/** An origin and what the host API lets it do (ADR-0018). */
export interface OriginGrant {
  origin: string;
  scopes: readonly Scope[];
}

/**
 * The entries of `VITE_EMBED_ALLOWED_ORIGINS`: `origin` or `origin=scope+scope` (`read`, `draw`,
 * `icons`, `screenshot`). A bare origin may call the host API's `read` methods. A scope that is not
 * one is dropped, so a typo grants less, never more.
 */
export function parseOriginGrants(raw: string | undefined): OriginGrant[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .map((entry) => {
      const equals = entry.indexOf("=");
      const origin = (equals < 0 ? entry : entry.slice(0, equals)).trim().replace(/\/+$/, "");
      if (equals < 0) return { origin, scopes: ["read"] as const };
      const wanted = entry
        .slice(equals + 1)
        .split("+")
        .map((scope) => scope.trim());
      return { origin, scopes: SCOPES.filter((scope) => wanted.includes(scope)) };
    })
    .filter((grant) => grant.origin.length > 0);
}

/** The origins alone, for the viewer, which only asks who may hand it a diagram. */
export function parseAllowedOrigins(raw: string | undefined): string[] {
  return parseOriginGrants(raw).map((grant) => grant.origin);
}

export const EMBED_ORIGIN_GRANTS: readonly OriginGrant[] = parseOriginGrants(
  import.meta.env.VITE_EMBED_ALLOWED_ORIGINS,
);

export const EMBED_ALLOWED_ORIGINS: readonly string[] = EMBED_ORIGIN_GRANTS.map(
  (grant) => grant.origin,
);

export function acceptsEmbedMessage(
  event: Pick<MessageEvent, "source" | "origin">,
  { self, parent, allowedOrigins }: EmbedMessageContext,
): boolean {
  // Not embedded: nothing has the standing of an embedding page.
  if (parent === self) return false;
  if (event.source !== parent) return false;
  if (allowedOrigins.length === 0) return true;
  return allowedOrigins.includes(event.origin);
}
