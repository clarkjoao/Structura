import { getCloudFamily } from "@/features/elements/families/cloud-family.registry";

/**
 * Catalog services by a name written in another tool (ADR-0015): an `architecture-beta` icon
 * (`logos:aws-lambda`, `logos:google-cloud-run`, `azure:functions`) or a technology. Reads the
 * registered families when called — never at module load, when the registry may be empty.
 */

export interface CatalogMatch {
  /** The category id, written as the element's type (`aws-compute`). */
  type: string;
  /** The service id (`lambda`). */
  serviceId: string;
}

const normalize = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Vendor words dropped from both sides before comparing: `Amazon S3` and `s3` are one service. */
const VENDOR_WORDS = /\b(amazon|aws|google|gcp|cloud|microsoft|azure)\b/g;
const stripVendor = (text: string) => normalize(text.toLowerCase().replace(VENDOR_WORDS, " "));

/** The service of `familyId` whose id or name matches `query`, exactly or without vendor words. */
export function findCatalogService(familyId: string, query: string): CatalogMatch | null {
  const family = getCloudFamily(familyId);
  if (!family || !query.trim()) return null;
  const exact = normalize(query);
  const bare = stripVendor(query.replace(/-/g, " "));
  const candidates = family.services;
  const byExact = candidates.find(
    (service) => normalize(service.id) === exact || normalize(service.name) === exact,
  );
  const match =
    byExact ??
    (bare
      ? candidates.find(
          (service) =>
            stripVendor(service.id.replace(/-/g, " ")) === bare ||
            stripVendor(service.name) === bare,
        )
      : undefined);
  return match ? { type: match.categoryId, serviceId: match.id } : null;
}

/** `logos:aws-lambda`, `aws:lambda`, `logos:google-cloud-run`, `logos:azure-functions`, `k8s:pod`. */
const ICON_FAMILIES: ReadonlyArray<{ family: string; prefixes: readonly string[] }> = [
  { family: "aws", prefixes: ["logos:aws-", "aws:", "aws-"] },
  { family: "gcp", prefixes: ["logos:google-cloud-", "logos:google-", "gcp:", "google:"] },
  { family: "azure", prefixes: ["logos:azure-", "logos:microsoft-azure-", "azure:"] },
  { family: "k8s", prefixes: ["logos:kubernetes-", "k8s:", "kubernetes:"] },
  { family: "oss", prefixes: ["logos:", "oss:"] },
];

/** The catalog service an icon name stands for, or null. */
export function catalogServiceForIcon(icon: string): CatalogMatch | null {
  const lower = icon.trim().toLowerCase();
  for (const { family, prefixes } of ICON_FAMILIES) {
    const prefix = prefixes.find((p) => lower.startsWith(p));
    if (!prefix) continue;
    const match = findCatalogService(family, lower.slice(prefix.length));
    if (match) return match;
  }
  return null;
}
