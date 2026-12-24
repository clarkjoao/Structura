/**
 * Collaboration protocol v3 — the wire contract shared by the relay and the browser client.
 *
 * This file is imported by both sides (the client through the `@collab-protocol` alias), so it
 * must stay dependency-free and runtime-neutral: no Node or DOM APIs, no imports.
 *
 * The full specification lives in docs/collab-protocol-v3.md.
 */

export const COLLAB_PROTOCOL_VERSION = 3;

/** Keyed entity collections of a diagram. Each entity is a flat record merged field by field. */
export const COLLECTIONS = [
  "components",
  "connections",
  "flows",
  "iconLibrary",
  "nodeLayouts",
  "edgeLayouts",
  "versions",
] as const;
export type CollectionName = (typeof COLLECTIONS)[number];

/**
 * The doc fields every relay has always accepted. A client that is not told otherwise (a
 * `joined` without `docFields`, from an older relay) sends only these.
 */
export const LEGACY_DOC_FIELDS = [
  "diagramId",
  "diagramName",
  "level",
  "domain",
  "description",
  "activeVersionId",
  "compareVersionId",
] as const;

/**
 * Top-level fields of a diagram, assigned whole. Beyond the legacy set: the reading direction
 * (`"TB"` or `null`, ADR-0013), the arrange settings (an object or `null`) and the diagram kind
 * (`kind` a string, `kindMode` `"freehand"`, `kindData` an object, each or `null`; ADR-0014). A
 * relay declares the list it accepts in `joined.docFields`, and a client sends nothing outside it.
 */
export const DOC_FIELDS = [
  ...LEGACY_DOC_FIELDS,
  "direction",
  "layoutSettings",
  "kind",
  "kindMode",
  "kindData",
] as const;
export type DocField = (typeof DOC_FIELDS)[number];

/** Doc fields fixed at seed time; a patch may not change them. */
export const IMMUTABLE_DOC_FIELDS: ReadonlySet<string> = new Set(["diagramId"]);

/**
 * Fields only the holder of an entity's soft lock may write. Everything else is
 * last-writer-wins per field.
 */
export const LOCK_GUARDED_FIELDS: Readonly<Partial<Record<CollectionName, readonly string[]>>> = {
  nodeLayouts: ["x", "y", "width", "height"],
  components: ["name", "description"],
  connections: ["label", "description"],
};

export const LIMITS = {
  maxParticipants: 50,
  /** Any single frame, in UTF-16 code units of its text. */
  maxFrameChars: 256 * 1024,
  /** Seed and snapshot chunk payloads. */
  chunkChars: 64 * 1024,
  maxSeedChars: 8 * 1024 * 1024,
  lockTtlMs: 3_000,
  /** Entities one `lock` message may name: a whole multi-selection drag goes in one message. */
  maxLockBatch: 500,
  /** Locks one connection may hold at once. */
  maxLocksPerClient: 1_000,
  hostGraceMs: 30_000,
} as const;

// ── Diagram state and patches ──────────────────────────────────────────────

export type Entity = Record<string, unknown>;
export type EntityMap = Record<string, Entity>;

export interface DiagramState {
  doc: Partial<Record<DocField, unknown>>;
  entities: Record<CollectionName, EntityMap>;
}

/**
 * Change to one entity: `null` removes it; otherwise `set` assigns fields and `unset` removes
 * fields. A field set to `null` keeps the value `null` — removal is only ever explicit.
 */
export type EntityPatch = { set?: Entity; unset?: string[] } | null;

export interface DiagramPatch {
  doc?: Partial<Record<DocField, unknown>>;
  entities?: Partial<Record<CollectionName, Record<string, EntityPatch>>>;
}

/** One accepted, ordered change: what every participant applies, in version order. */
export interface Entry {
  version: number;
  opId: string;
  sender: string;
  patch: DiagramPatch;
}

export interface CollabUser {
  id: string;
  name: string;
  color: string;
}

export interface Participant {
  clientId: string;
  user: CollabUser;
  role: "host" | "guest";
}

export interface CursorEntry {
  clientId: string;
  cursor: { x: number; y: number } | null;
  activeElementId: string | null;
}

// ── Messages: client → server ──────────────────────────────────────────────

export type ClientMessage =
  | {
      type: "create";
      protocol: number;
      roomId: string;
      user: CollabUser;
      seedChars: number;
      seedChunks: number;
      /** Present only on a reseed after `room_unknown`: the credential the room was created with. */
      hostToken?: string;
    }
  | { type: "seed:chunk"; index: number; data: string }
  | { type: "seed:commit" }
  | {
      type: "join";
      protocol: number;
      roomId: string;
      user: CollabUser;
      /** Present to join as host. */
      hostToken?: string;
      /** Last version this client fully applied; only when its state provably equals it. */
      resumeFrom?: number;
      /** The room incarnation `resumeFrom` belongs to (from `joined.epoch`). */
      resumeEpoch?: string;
    }
  | { type: "patch"; opId: string; baseVersion: number; patch: DiagramPatch }
  | {
      type: "lock";
      action: "acquire" | "renew" | "release";
      /** One entity; `entityIds` names several (a multi-selection) in one message. */
      entityId?: string;
      entityIds?: string[];
    }
  | { type: "cursor"; cursor: { x: number; y: number } | null; activeElementId: string | null }
  | { type: "close" }
  | { type: "ping" }
  | { type: "pong" };

// ── Messages: server → client ──────────────────────────────────────────────

export type SessionCloseReason = "host_closed" | "host_timeout" | "idle_timeout";

export type ErrorCode =
  | "invalid_message"
  | "protocol_mismatch"
  | "not_joined"
  | "already_joined"
  | "unauthorized"
  | "room_unknown"
  | "room_exists"
  | "not_ready"
  | "room_full"
  | "session_closed"
  | "too_large"
  | "invalid_seed"
  | "rate_limited"
  | "unavailable";

export type ServerMessage =
  | { type: "created"; roomId: string; clientId: string; hostToken: string }
  | {
      type: "joined";
      clientId: string;
      role: "host" | "guest";
      version: number;
      participants: Participant[];
      maxParticipants: number;
      hostOnline: boolean;
      /**
       * Identity of this incarnation of the room. A room recreated after a storage loss reuses
       * its id but not its epoch, so versions from the old one are never resumed into it.
       */
      epoch: string;
      /** Present when the resume was served by replay; otherwise a snapshot follows. */
      catchup?: Entry[];
      /**
       * The doc fields this relay accepts. Absent from an older relay, which accepts only
       * `LEGACY_DOC_FIELDS`; a client never sends a field outside the list.
       */
      docFields?: string[];
    }
  | { type: "snapshot:chunk"; index: number; total: number; data: string }
  | { type: "snapshot:end"; version: number }
  | ({ type: "entry" } & Entry)
  | { type: "ack"; opId: string; applied: boolean; version: number }
  | { type: "lock:result"; entityId: string; granted: boolean; holder: string | null }
  | { type: "lock"; entityId: string; holder: string | null; ttlMs: number }
  | { type: "cursors"; entries: CursorEntry[] }
  | { type: "peer:joined"; participant: Participant; participantCount: number }
  | { type: "peer:left"; clientId: string; participantCount: number }
  | { type: "host:status"; online: boolean }
  | { type: "session:closed"; reason: SessionCloseReason }
  | { type: "error"; code: ErrorCode; message: string; limit?: number; size?: number }
  | { type: "ping" }
  | { type: "pong" };

// ── Guards ─────────────────────────────────────────────────────────────────

const DANGEROUS_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Room ids end up inside storage keys, so they are restricted to a plain alphabet. */
export function isRoomId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value) && isSafeKey(value);
}

/** Minimum length of a room id at `create`: it is the only guest credential (22 base64 chars is 128 bits). */
export const MIN_NEW_ROOM_ID_LENGTH = 22;

/** A room id a host may create: a valid room id that is long enough not to be guessed. */
export function isNewRoomId(value: unknown): value is string {
  return isRoomId(value) && value.length >= MIN_NEW_ROOM_ID_LENGTH;
}

/** A host token a client supplies at `create` or presents at `join`: server-issued ones are 43 base64url chars. */
export function isHostToken(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{32,256}$/.test(value);
}

export function isSafeKey(key: string): boolean {
  return key.length > 0 && key.length <= 256 && !DANGEROUS_KEYS.has(key);
}

const COLLECTION_SET: ReadonlySet<string> = new Set(COLLECTIONS);
const DOC_FIELD_SET: ReadonlySet<string> = new Set(DOC_FIELDS);

export function isCollectionName(value: string): value is CollectionName {
  return COLLECTION_SET.has(value);
}

export function isDocField(value: string): value is DocField {
  return DOC_FIELD_SET.has(value);
}

/** True when no object key anywhere in `value` could pollute a prototype. */
export function hasOnlySafeKeys(value: unknown, depth = 0): boolean {
  if (depth > 64) return false;
  if (Array.isArray(value)) return value.every((item) => hasOnlySafeKeys(item, depth + 1));
  if (!isRecord(value)) return true;
  for (const [key, child] of Object.entries(value)) {
    if (DANGEROUS_KEYS.has(key)) return false;
    if (!hasOnlySafeKeys(child, depth + 1)) return false;
  }
  return true;
}

export function isCollabUser(value: unknown): value is CollabUser {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    value.id.length <= 128 &&
    typeof value.name === "string" &&
    value.name.length <= 128 &&
    typeof value.color === "string" &&
    value.color.length <= 32
  );
}

function isEntityPatch(value: unknown): value is EntityPatch {
  if (value === null) return true;
  if (!isRecord(value)) return false;
  for (const key of Object.keys(value)) if (key !== "set" && key !== "unset") return false;
  if (value.set !== undefined) {
    if (!isRecord(value.set)) return false;
    for (const field of Object.keys(value.set)) if (!isSafeKey(field)) return false;
    if (!hasOnlySafeKeys(value.set)) return false;
  }
  if (value.unset !== undefined) {
    if (!Array.isArray(value.unset)) return false;
    for (const field of value.unset)
      if (typeof field !== "string" || !isSafeKey(field)) return false;
  }
  return true;
}

/** Exactly one of `entityId` or a non-empty, bounded `entityIds`. */
function isLockTarget(value: Record<string, unknown>): boolean {
  if (value.entityId !== undefined) {
    return (
      value.entityIds === undefined &&
      typeof value.entityId === "string" &&
      isSafeKey(value.entityId)
    );
  }
  return (
    Array.isArray(value.entityIds) &&
    value.entityIds.length > 0 &&
    value.entityIds.length <= LIMITS.maxLockBatch &&
    value.entityIds.every((id) => typeof id === "string" && isSafeKey(id))
  );
}

/** The entities a `lock` message names, without repeats. */
export function lockTargets(message: { entityId?: string; entityIds?: string[] }): string[] {
  return message.entityId !== undefined ? [message.entityId] : [...new Set(message.entityIds)];
}

export function isDiagramPatch(value: unknown): value is DiagramPatch {
  if (!isRecord(value)) return false;
  for (const key of Object.keys(value)) if (key !== "doc" && key !== "entities") return false;
  if (value.doc !== undefined) {
    if (!isRecord(value.doc)) return false;
    for (const field of Object.keys(value.doc)) if (!isDocField(field)) return false;
    if (!hasOnlySafeKeys(value.doc)) return false;
  }
  if (value.entities !== undefined) {
    if (!isRecord(value.entities)) return false;
    for (const [collection, byId] of Object.entries(value.entities)) {
      if (!isCollectionName(collection) || !isRecord(byId)) return false;
      for (const [entityId, entityPatch] of Object.entries(byId)) {
        if (!isSafeKey(entityId) || !isEntityPatch(entityPatch)) return false;
      }
    }
  }
  return true;
}

export function isDiagramState(value: unknown): value is DiagramState {
  if (!isRecord(value) || !isRecord(value.doc) || !isRecord(value.entities)) return false;
  for (const field of Object.keys(value.doc)) if (!isDocField(field)) return false;
  for (const collection of COLLECTIONS) {
    const byId = value.entities[collection];
    if (!isRecord(byId)) return false;
    for (const [entityId, entity] of Object.entries(byId)) {
      if (!isSafeKey(entityId) || !isRecord(entity)) return false;
    }
  }
  return hasOnlySafeKeys(value);
}

export function isEntry(value: unknown): value is Entry {
  return (
    isRecord(value) &&
    typeof value.version === "number" &&
    typeof value.opId === "string" &&
    typeof value.sender === "string" &&
    isDiagramPatch(value.patch)
  );
}

function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === "string";
}

function isCursor(value: unknown): value is { x: number; y: number } | null {
  return (
    value === null || (isRecord(value) && Number.isFinite(value.x) && Number.isFinite(value.y))
  );
}

type Frame = Record<string, unknown>;

const isJoinResumeFrom = (value: unknown): boolean =>
  value === undefined || (Number.isInteger(value) && (value as number) >= 0);

const isCreateFrame = (value: Frame): boolean =>
  typeof value.protocol === "number" &&
  isNewRoomId(value.roomId) &&
  isCollabUser(value.user) &&
  Number.isInteger(value.seedChars) &&
  Number.isInteger(value.seedChunks) &&
  (value.hostToken === undefined || isHostToken(value.hostToken));

const isSeedChunkFrame = (value: Frame): boolean =>
  Number.isInteger(value.index) && typeof value.data === "string";

const isJoinFrame = (value: Frame): boolean =>
  typeof value.protocol === "number" &&
  isRoomId(value.roomId) &&
  isCollabUser(value.user) &&
  (value.hostToken === undefined || isHostToken(value.hostToken)) &&
  isOptionalString(value.resumeEpoch) &&
  isJoinResumeFrom(value.resumeFrom);

const isPatchFrame = (value: Frame): boolean =>
  typeof value.opId === "string" &&
  value.opId.length > 0 &&
  value.opId.length <= 128 &&
  Number.isInteger(value.baseVersion) &&
  isDiagramPatch(value.patch);

const isLockFrame = (value: Frame): boolean =>
  (value.action === "acquire" || value.action === "renew" || value.action === "release") &&
  isLockTarget(value);

const isCursorFrame = (value: Frame): boolean =>
  "cursor" in value &&
  isCursor(value.cursor) &&
  (value.activeElementId === null || typeof value.activeElementId === "string");

/** Frames that carry fields to validate, by type. The rest carry only their type. */
const FRAME_VALIDATORS = new Map<string, (value: Frame) => boolean>([
  ["create", isCreateFrame],
  ["seed:chunk", isSeedChunkFrame],
  ["join", isJoinFrame],
  ["patch", isPatchFrame],
  ["lock", isLockFrame],
  ["cursor", isCursorFrame],
]);

const BARE_FRAME_TYPES = new Set(["seed:commit", "close", "ping", "pong"]);

/** Parse and validate one inbound frame. Returns null for anything that is not a v3 message. */
export function parseClientMessage(raw: string): ClientMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(value) || typeof value.type !== "string") return null;

  if (BARE_FRAME_TYPES.has(value.type)) return { type: value.type } as ClientMessage;
  const validate = FRAME_VALIDATORS.get(value.type);
  return validate?.(value) ? (value as ClientMessage) : null;
}

// ── State helpers shared by both sides ─────────────────────────────────────

export function emptyDiagramState(): DiagramState {
  const entities = {} as Record<CollectionName, EntityMap>;
  for (const collection of COLLECTIONS) entities[collection] = {};
  return { doc: {}, entities };
}

/**
 * Apply an already-accepted patch (an entry's effective patch) to a state, immutably.
 * Untouched collections and entities keep their identity.
 */
export function applyEffectivePatch(state: DiagramState, patch: DiagramPatch): DiagramState {
  let doc = state.doc;
  if (patch.doc && Object.keys(patch.doc).length > 0) doc = { ...state.doc, ...patch.doc };

  let entities = state.entities;
  if (patch.entities) {
    for (const collection of COLLECTIONS) {
      const byId = patch.entities[collection];
      if (!byId) continue;
      const next: EntityMap = { ...entities[collection] };
      for (const [entityId, entityPatch] of Object.entries(byId)) {
        if (entityPatch === null) {
          delete next[entityId];
          continue;
        }
        const merged: Entity = { ...(next[entityId] ?? {}), ...(entityPatch.set ?? {}) };
        for (const field of entityPatch.unset ?? []) delete merged[field];
        next[entityId] = merged;
      }
      if (entities === state.entities) entities = { ...state.entities };
      entities[collection] = next;
    }
  }

  return doc === state.doc && entities === state.entities ? state : { doc, entities };
}

export function isEmptyPatch(patch: DiagramPatch): boolean {
  if (patch.doc && Object.keys(patch.doc).length > 0) return false;
  if (!patch.entities) return true;
  return Object.values(patch.entities).every((byId) => !byId || Object.keys(byId).length === 0);
}

/** Split a string into fixed-size chunks (at least one, possibly empty). */
export function chunkString(text: string, size: number = LIMITS.chunkChars): string[] {
  if (text.length === 0) return [""];
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size));
  return chunks;
}
