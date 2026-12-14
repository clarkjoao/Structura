import type { BoundaryType } from "@/features/diagram/model/boundary-type";

/**
 * A boundary type from the word a Mermaid author writes for it (ADR-0017): a C4 boundary's type
 * argument or an `architecture-beta` group's icon. Read loosely — case, spaces, dashes and
 * underscores do not matter — so `Bounded Context`, `bounded-context` and `bc` agree.
 */
const WORDS: ReadonlyArray<{ type: BoundaryType; words: readonly string[] }> = [
  { type: "quantum", words: ["quantum", "architecturequantum", "quanta"] },
  { type: "bounded-context", words: ["boundedcontext", "bc", "context", "contextodelimitado"] },
  { type: "system", words: ["system", "softwaresystem", "sistema"] },
  { type: "network", words: ["network", "vpc", "subnet", "zone", "networkzone", "rede"] },
];

export function boundaryTypeFromWord(word: string | undefined): BoundaryType | undefined {
  const folded = (word ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (!folded) return undefined;
  return WORDS.find(({ words }) => words.includes(folded))?.type;
}

/**
 * A boundary word that names a DDD domain rather than a panel: `Boundary(sales, "Sales", "domain")`.
 * Structura keeps no panel for it; the contexts inside carry the domain as a field of their own, so
 * the layout stays flat (ADR-0017 amendment).
 */
export function isDomainWord(word: string | undefined): boolean {
  const folded = (word ?? "").toLowerCase().replace(/[^a-z]/g, "");
  return folded === "domain" || folded === "dominio" || folded === "businessdomain";
}
