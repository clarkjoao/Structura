/**
 * What a boundary stands for: a deployable quantum, a DDD bounded context (ADR-0017), a system,
 * a network zone. A DDD domain is not a type: an element's domain is the group it sits in.
 */
export type BoundaryType = "quantum" | "bounded-context" | "system" | "network";

export const BOUNDARY_TYPES: readonly BoundaryType[] = [
  "quantum",
  "bounded-context",
  "system",
  "network",
];

/** A boundary type, from any value: imports and plugins hand raw strings. */
export function isBoundaryType(value: unknown): value is BoundaryType {
  return typeof value === "string" && (BOUNDARY_TYPES as readonly string[]).includes(value);
}
