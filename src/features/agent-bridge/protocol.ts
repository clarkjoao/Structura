/**
 * The agent bridge's wire protocol (ADR-0016), version 1.
 *
 * Shared verbatim by the app (`src/features/agent-bridge/protocol.ts`) and the MCP server
 * (`mcp/src/protocol.ts`, copied by `npm run sync-protocol` in `mcp/`); a test fails when the two
 * differ. Self-contained on purpose: no imports.
 *
 * The tab connects to the server, says hello with the pairing token, and then answers the
 * server's requests. Everything an agent sees is English (labels, problem messages, guides).
 */

export const AGENT_BRIDGE_PROTOCOL = 1;

/** Close code the server uses for a hello it refuses (wrong token or protocol). */
export const CLOSE_UNAUTHORIZED = 4001;
/** Close code when a newer tab took the bridge over. */
export const CLOSE_REPLACED = 4002;

export interface HelloMessage {
  type: "hello";
  protocol: number;
  token: string;
  app: { version: string };
}

export interface WelcomeMessage {
  type: "welcome";
  server: { version: string };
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

export interface BridgeRenderResult {
  diagramId: string;
  diagramName: string;
  added: { elements: number; connections: number; flows: number };
  problems: BridgeProblem[];
  warnings: string[];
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

export interface RequestMessage<M extends BridgeMethod = BridgeMethod> {
  type: "request";
  id: number;
  method: M;
  params: BridgeMethods[M]["params"];
}

/** `not_found`, `invalid`, `unsupported`, `failed`, `unknown_method`. */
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
