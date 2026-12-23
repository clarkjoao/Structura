import type { AdrRecord } from "@/features/diagram/model/adr.types";

/**
 * Reads the `adrs` field of a manifest/workspace payload. Returns `undefined` when the
 * field is absent or malformed (manifests written before ADRs existed), so callers can
 * leave the local records alone instead of wiping them.
 */
export function readAdrsField(source: { adrs?: unknown }): Record<string, AdrRecord> | undefined {
  const raw = source.adrs;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  return raw as Record<string, AdrRecord>;
}

/** Merges remote records into local, keeping the newer `updatedAt` per id. */
export function mergeAdrs(
  local: Record<string, AdrRecord>,
  remote: Record<string, AdrRecord>,
): Record<string, AdrRecord> {
  const result = { ...local };
  for (const [id, remoteAdr] of Object.entries(remote)) {
    const localAdr = result[id];
    if (!localAdr || remoteAdr.updatedAt > localAdr.updatedAt) result[id] = remoteAdr;
  }
  return result;
}
