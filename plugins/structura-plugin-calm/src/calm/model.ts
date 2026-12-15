/**
 * The part of a CALM architecture this plugin reads (FINOS CALM, schema `core.json` /
 * `flow.json`; release 1.x). Loose on purpose: CALM nodes and relationships allow extra
 * properties, and a document may be incomplete while an agent is still writing it.
 */

export const NODE_TYPES = [
  "actor",
  "ecosystem",
  "system",
  "service",
  "database",
  "network",
  "ldap",
  "webclient",
  "data-asset",
] as const;

export const PROTOCOLS = [
  "HTTP",
  "HTTPS",
  "FTP",
  "SFTP",
  "JDBC",
  "WebSocket",
  "SocketIO",
  "LDAP",
  "AMQP",
  "TLS",
  "mTLS",
  "TCP",
] as const;

export interface CalmNode {
  "unique-id"?: unknown;
  "node-type"?: unknown;
  name?: unknown;
  description?: unknown;
  details?: { "detailed-architecture"?: unknown; "required-pattern"?: unknown };
  [extra: string]: unknown;
}

export interface CalmNodeInterface {
  node?: unknown;
  interfaces?: unknown;
}

export interface CalmRelationshipType {
  interacts?: { actor?: unknown; nodes?: unknown };
  connects?: { source?: CalmNodeInterface; destination?: CalmNodeInterface };
  "deployed-in"?: { container?: unknown; nodes?: unknown };
  "composed-of"?: { container?: unknown; nodes?: unknown };
  options?: unknown;
}

export interface CalmRelationship {
  "unique-id"?: unknown;
  description?: unknown;
  protocol?: unknown;
  "relationship-type"?: CalmRelationshipType;
  [extra: string]: unknown;
}

export interface CalmTransition {
  "relationship-unique-id"?: unknown;
  "sequence-number"?: unknown;
  description?: unknown;
  direction?: unknown;
}

export interface CalmFlow {
  "unique-id"?: unknown;
  name?: unknown;
  description?: unknown;
  transitions?: unknown;
}

export interface CalmDocument {
  $schema?: unknown;
  nodes?: unknown;
  relationships?: unknown;
  flows?: unknown;
  controls?: unknown;
  metadata?: unknown;
  adrs?: unknown;
}

export const asString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

export const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The relationship's kind, when it has exactly one of the five CALM kinds. */
export type RelationshipKind = "connects" | "interacts" | "deployed-in" | "composed-of" | "options";
const KINDS: readonly RelationshipKind[] = [
  "connects",
  "interacts",
  "deployed-in",
  "composed-of",
  "options",
];
export function kindOf(relationship: CalmRelationship): RelationshipKind | null {
  const type = relationship["relationship-type"];
  if (!isRecord(type)) return null;
  return KINDS.find((kind) => kind in type) ?? null;
}

/** Ids a relationship names, by role: where it starts, where it ends, or what it holds. */
export interface RelationshipEnds {
  kind: RelationshipKind;
  /** `connects`: source; `interacts`: the actor; containment: the container. */
  from?: string;
  /** `connects`: destination; `interacts` / containment: the nodes. */
  to: string[];
}
export function endsOf(relationship: CalmRelationship): RelationshipEnds | null {
  const kind = kindOf(relationship);
  const type = relationship["relationship-type"] as CalmRelationshipType | undefined;
  if (!kind || !type) return null;
  if (kind === "connects") {
    const source = asString(type.connects?.source?.node);
    const destination = asString(type.connects?.destination?.node);
    return { kind, ...(source ? { from: source } : {}), to: destination ? [destination] : [] };
  }
  if (kind === "interacts") {
    const actor = asString(type.interacts?.actor);
    return {
      kind,
      ...(actor ? { from: actor } : {}),
      to: asArray(type.interacts?.nodes).flatMap((n) => asString(n) ?? []),
    };
  }
  if (kind === "options") return { kind, to: [] };
  const holder = type[kind];
  const container = asString(holder?.container);
  return {
    kind,
    ...(container ? { from: container } : {}),
    to: asArray(holder?.nodes).flatMap((n) => asString(n) ?? []),
  };
}
