/** MADR-style status of an architecture decision record. */
export const ADR_STATUSES = [
  "proposed",
  "accepted",
  "rejected",
  "deprecated",
  "superseded",
] as const;

export type AdrStatus = (typeof ADR_STATUSES)[number];

export function isAdrStatus(value: unknown): value is AdrStatus {
  return typeof value === "string" && (ADR_STATUSES as readonly string[]).includes(value);
}

/**
 * A reference from a record to a diagram, or to one component of a diagram. Never
 * resolved on write: the diagram or component may be deleted later, and readers
 * must treat an unresolvable link as "gone", not as an error.
 */
export interface AdrLink {
  diagramId: string;
  componentId?: string;
}

/** A workspace-level architecture decision record (MADR fields). */
export interface AdrRecord {
  id: string;
  /** 1-based sequence number, shown as ADR-0001; never reused after a delete. */
  number: number;
  title: string;
  status: AdrStatus;
  context: string;
  decision: string;
  consequences: string;
  links: AdrLink[];
  createdAt: number;
  updatedAt: number;
}

export type AdrInput = Partial<
  Pick<AdrRecord, "title" | "status" | "context" | "decision" | "consequences" | "links">
>;
