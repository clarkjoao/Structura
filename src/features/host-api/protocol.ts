/**
 * The host API contract (ADR-0018) and the WebSocket envelope of the agent bridge (ADR-0016).
 *
 * Shared verbatim by the app (`src/features/host-api/protocol.ts`) and the MCP server
 * (`mcp/src/protocol.ts`, copied by `npm run sync-protocol` in `mcp/`); a test fails when the two
 * differ. Self-contained on purpose: no imports. The type names keep their `Bridge*` spelling
 * from before the contract was shared by more than one transport.
 *
 * The tab connects to the server, says hello with the pairing token, and then answers the
 * server's requests. Everything an agent sees is English (labels, problem messages, guides).
 */

export const AGENT_BRIDGE_PROTOCOL = 1;

/**
 * The host API's version, semver (ADR-0018), by the plugin API's rule: a new method or an
 * optional field is a minor; removing a method or changing what one means is a major. A peer
 * that announces another major is refused.
 */
export const HOST_API_VERSION = "1.0.0";

/** The major of a `x.y.z` version, or null when it is not one. */
export function hostApiMajor(version: string): number | null {
  const match = /^(\d+)\.\d+\.\d+$/.exec(version);
  return match ? Number(match[1]) : null;
}

/**
 * Whether a peer announcing `version` speaks this host API. A peer that announces nothing
 * predates versioning and speaks 1.x.
 */
export function hostApiCompatible(version: string | undefined): boolean {
  if (version === undefined) return hostApiMajor(HOST_API_VERSION) === 1;
  return hostApiMajor(version) === hostApiMajor(HOST_API_VERSION);
}

/** Close code the server uses for a hello it refuses (wrong token or protocol). */
export const CLOSE_UNAUTHORIZED = 4001;
/** Close code when a newer tab took the bridge over. */
export const CLOSE_REPLACED = 4002;
/** Close code when a peer announces a host API major this side does not speak. */
export const CLOSE_INCOMPATIBLE = 4003;

export interface HelloMessage {
  type: "hello";
  protocol: number;
  token: string;
  app: { version: string };
  /** The host API version the tab serves; absent from a build that predates versioning. */
  hostApi?: string;
}

export interface WelcomeMessage {
  type: "welcome";
  server: { version: string };
  /** The host API version the server expects. */
  hostApi?: string;
}

export interface BridgeLanguage {
  id: string;
  label: string;
  extensions: string[];
  builtIn: boolean;
  canParse: boolean;
  canSerialize: boolean;
}

export interface BridgeProblem {
  code: string;
  severity: "error" | "warning" | "info";
  line?: number;
  column?: number;
  message: string;
  hint?: string;
}

export interface BridgeDiagramSummary {
  id: string;
  name: string;
  folder: string | null;
  elements: number;
  connections: number;
  flows: number;
  /** Whether this diagram is the one open in the tab. */
  open: boolean;
}

export interface BridgeElement {
  id: string;
  type: string;
  name: string;
  parentId: string | null;
  technology: string | null;
  service: string | null;
}

export interface BridgeConnection {
  id: string;
  sourceId: string;
  targetId: string;
  label: string;
  technology: string | null;
}

export interface BridgeDiagram {
  id: string;
  name: string;
  elements: BridgeElement[];
  connections: BridgeConnection[];
  flows: Array<{ id: string; name: string; steps: number }>;
  /** The diagram written in `as`, when asked and the language can serialize. */
  text?: string;
}

/**
 * How `diagrams.render` leaves what it drew (ADR-0018): `apply` as one undo step, or `propose` —
 * applied and marked, offered to the user with Keep and Discard. The tab's own setting can require
 * `propose` whatever the caller asked.
 */
export type ReviewMode = "propose" | "apply";

export interface BridgeRenderResult {
  diagramId: string;
  diagramName: string;
  added: { elements: number; connections: number; flows: number };
  problems: BridgeProblem[];
  warnings: string[];
  /** Present when what was drawn awaits the user's Keep or Discard. */
  proposal?: { suggestionId: string };
}

/** Every method: its params and its result. */
export interface BridgeMethods {
  "languages.list": { params: Record<string, never>; result: BridgeLanguage[] };
  "languages.guide": { params: { language: string }; result: { guide: string } };
  "languages.validate": {
    /** `kind`: check the text as that diagram kind reads it (ADR-0017), e.g. `guided`. */
    params: { language: string; text: string; kind?: string };
    result: { problems: BridgeProblem[] };
  };
  "diagrams.list": { params: Record<string, never>; result: BridgeDiagramSummary[] };
  "diagrams.get": { params: { id: string; as?: string }; result: BridgeDiagram };
  "diagrams.render": {
    /**
     * `kind`: the new diagram is of that kind and the text goes through the kind's own reader
     * (ADR-0017). A target diagram with a kind always uses its kind.
     */
    params: {
      language: string;
      text: string;
      diagramId?: string;
      newDiagramName?: string;
      kind?: string;
      /** Default `apply`; the user's setting can force `propose`. */
      review?: ReviewMode;
    };
    result: BridgeRenderResult;
  };
  "diagrams.export": { params: { id: string; language: string }; result: { text: string } };
  "diagrams.screenshot": { params: { id: string }; result: { png: string } };
  /**
   * Adds an SVG icon to the user's icon library (ADR-0017): sanitized, at most 64 KB, add-only —
   * a name already there returns that icon unchanged (`created: false`).
   */
  "icons.add": {
    params: { name: string; svg: string };
    result: { id: string; name: string; created: boolean };
  };
}

export type BridgeMethod = keyof BridgeMethods;

/** What a session may do (ADR-0018). No scope deletes or edits what exists. */
export type Scope = "read" | "draw" | "icons" | "screenshot";

export const SCOPES: readonly Scope[] = ["read", "draw", "icons", "screenshot"];

/** The scope each method needs. */
export const METHOD_SCOPE: Readonly<Record<BridgeMethod, Scope>> = {
  "languages.list": "read",
  "languages.guide": "read",
  "languages.validate": "read",
  "diagrams.list": "read",
  "diagrams.get": "read",
  "diagrams.export": "read",
  "diagrams.render": "draw",
  "icons.add": "icons",
  "diagrams.screenshot": "screenshot",
};

export type HostParams<M extends BridgeMethod> = BridgeMethods[M]["params"];
export type HostResult<M extends BridgeMethod> = BridgeMethods[M]["result"];

export interface RequestMessage<M extends BridgeMethod = BridgeMethod> {
  type: "request";
  id: number;
  method: M;
  params: BridgeMethods[M]["params"];
}

/** `not_found`, `invalid`, `unsupported`, `failed`, `unknown_method`, `forbidden`. */
export interface BridgeError {
  code: string;
  message: string;
}

export type ResponseMessage =
  | { type: "response"; id: number; result: unknown }
  | { type: "response"; id: number; error: BridgeError };

export const BRIDGE_METHODS: readonly BridgeMethod[] = [
  "languages.list",
  "languages.guide",
  "languages.validate",
  "diagrams.list",
  "diagrams.get",
  "diagrams.render",
  "diagrams.export",
  "diagrams.screenshot",
  "icons.add",
];

export function isBridgeMethod(value: unknown): value is BridgeMethod {
  return typeof value === "string" && (BRIDGE_METHODS as readonly string[]).includes(value);
}

/** `<port>.<token>`, as the `agent` URL parameter carries it. */
export function formatPairing(port: number, token: string): string {
  return `${port}.${token}`;
}

/** The pairing in an `agent` parameter, or null when it is not one. Loopback is implied. */
export function parsePairing(value: string | null): { port: number; token: string } | null {
  const match = /^(\d{4,5})\.([A-Za-z0-9_-]{16,128})$/.exec(value ?? "");
  if (!match) return null;
  const port = Number(match[1]);
  if (port < 1024 || port > 65535) return null;
  return { port, token: match[2] };
}
