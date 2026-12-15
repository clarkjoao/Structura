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

/** The family a vendor word names, so `Google Pub/Sub` searches GCP only. */
const VENDOR_FAMILY: ReadonlyArray<{ family: string; words: RegExp }> = [
  { family: "aws", words: /\b(aws|amazon)\b/i },
  { family: "gcp", words: /\b(gcp|google)\b/i },
  { family: "azure", words: /\b(azure|microsoft)\b/i },
  { family: "k8s", words: /\b(k8s|kubernetes)\b/i },
];

/**
 * Families searched when a technology names no vendor. GCP, Azure and Kubernetes have services
 * named by common words (`Storage`, `Functions`, `Service`), so they need their vendor named.
 */
const UNNAMED_VENDOR_FAMILIES = ["aws", "oss"] as const;

function matchTechnologyPart(part: string): CatalogMatch | null {
  const vendor = VENDOR_FAMILY.find(({ words }) => words.test(part));
  const k8sWord = /\b(k8s|kubernetes)\b/gi;
  const families = vendor ? [vendor.family] : UNNAMED_VENDOR_FAMILIES;
  const query = vendor?.family === "k8s" ? part.replace(k8sWord, " ").trim() : part;
  for (const family of families) {
    const match = findCatalogService(family, query);
    if (match) return match;
  }
  return null;
}

/**
 * The catalog service a technology names (`AWS Lambda`, `DynamoDB`, `Google Pub/Sub`), or null.
 * The whole text first, then each part of a list (`Go, AWS Lambda`). Exact names only, so `Go`
 * or `React` never become a service.
 */
export function catalogServiceForTechnology(technology: string): CatalogMatch | null {
  const text = technology.trim();
  if (!text) return null;
  const whole = matchTechnologyPart(text);
  if (whole) return whole;
  const parts = text
    .split(/\s*(?:,|\/(?!\w)|\+|;|\bon\b|\bem\b)\s*/i)
    .filter((part) => part && part !== text);
  for (const part of parts) {
    const match = matchTechnologyPart(part);
    if (match) return match;
  }
  return null;
}
