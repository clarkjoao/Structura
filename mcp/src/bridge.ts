import { randomBytes } from "node:crypto";
import { WebSocketServer, type WebSocket } from "ws";
import {
  AGENT_BRIDGE_PROTOCOL,
  CLOSE_INCOMPATIBLE,
  CLOSE_REPLACED,
  CLOSE_UNAUTHORIZED,
  HOST_API_VERSION,
  formatPairing,
  hostApiCompatible,
  type BridgeMethod,
  type BridgeMethods,
  type ResponseMessage,
} from "./protocol.js";

/**
 * The loopback end of the agent bridge (ADR-0016): one Structura tab connects here, says hello
 * with the run's token, and answers requests. Listens on 127.0.0.1 only.
 */

export class BridgeError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface BridgeOptions {
  port: number;
  /** Pinned token; a random one per run otherwise. */
  token?: string;
  /** Structura's address, for the link the user opens. */
  appUrl: string;
  version: string;
  timeoutMs?: number;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

export class Bridge {
  readonly token: string;
  private server: WebSocketServer | null = null;
  private tab: WebSocket | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();

  constructor(private readonly options: BridgeOptions) {
    this.token = options.token ?? randomBytes(18).toString("base64url");
  }

  /** The link that pairs a tab with this run. */
  get pairingUrl(): string {
    const url = new URL(this.options.appUrl);
    url.searchParams.set("agent", formatPairing(this.port, this.token));
    return url.toString();
  }

  get port(): number {
    const address = this.server?.address();
    return address && typeof address === "object" ? address.port : this.options.port;
  }

  get connected(): boolean {
    return this.tab !== null;
  }

  async start(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const server = new WebSocketServer({ host: "127.0.0.1", port: this.options.port });
      server.once("listening", () => resolve());
      server.once("error", reject);
      server.on("connection", (socket) => this.accept(socket));
      this.server = server;
    });
  }

  async stop(): Promise<void> {
    this.tab?.close();
    this.tab = null;
    for (const [, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(new BridgeError("closed", "The bridge stopped."));
    }
    this.pending.clear();
    await new Promise<void>((resolve) =>
      this.server ? this.server.close(() => resolve()) : resolve(),
    );
    this.server = null;
  }

  private accept(socket: WebSocket): void {
    let authenticated = false;
    const helloTimer = setTimeout(() => {
      if (!authenticated) socket.close(CLOSE_UNAUTHORIZED, "No hello");
    }, 5000);

    socket.on("message", (raw) => {
      let message: unknown;
      try {
        message = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (!isRecord(message)) return;
      if (!authenticated) {
        if (
          message.type === "hello" &&
          message.token === this.token &&
          message.protocol === AGENT_BRIDGE_PROTOCOL
        ) {
          // Right token, but a host API this server does not speak (ADR-0018): refused apart from
          // a wrong token, so the tab can tell the user which of the two it is.
          if (
            !hostApiCompatible(typeof message.hostApi === "string" ? message.hostApi : undefined)
          ) {
            clearTimeout(helloTimer);
            socket.close(CLOSE_INCOMPATIBLE, "Incompatible host API");
            return;
          }
          authenticated = true;
          clearTimeout(helloTimer);
          // One tab at a time: the newest wins.
          if (this.tab && this.tab !== socket) this.tab.close(CLOSE_REPLACED, "Replaced");
          this.tab = socket;
          socket.send(
            JSON.stringify({
              type: "welcome",
              server: { version: this.options.version },
              hostApi: HOST_API_VERSION,
            }),
          );
        } else {
          socket.close(CLOSE_UNAUTHORIZED, "Unauthorized");
        }
        return;
      }
      if (isResponse(message)) this.settle(message);
    });

    socket.on("close", () => {
      clearTimeout(helloTimer);
      if (this.tab === socket) {
        this.tab = null;
        for (const [id, pending] of this.pending) {
          clearTimeout(pending.timer);
          pending.reject(new BridgeError("disconnected", "The Structura tab disconnected."));
          this.pending.delete(id);
        }
      }
    });
  }

  private settle(message: ResponseMessage): void {
    const pending = this.pending.get(message.id);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending.delete(message.id);
    if ("error" in message)
      pending.reject(new BridgeError(message.error.code, message.error.message));
    else pending.resolve(message.result);
  }

  /** Asks the tab; rejects with `not_connected`, the tab's error, or `timeout`. */
  call<M extends BridgeMethod>(
    method: M,
    params: BridgeMethods[M]["params"],
  ): Promise<BridgeMethods[M]["result"]> {
    const tab = this.tab;
    if (!tab) {
      return Promise.reject(new BridgeError("not_connected", "No Structura tab is connected."));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new BridgeError("timeout", `Structura did not answer ${method} in time.`));
      }, this.options.timeoutMs ?? 30_000);
      this.pending.set(id, {
        resolve: (value) => resolve(value as BridgeMethods[M]["result"]),
        reject,
        timer,
      });
      tab.send(JSON.stringify({ type: "request", id, method, params }));
    });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isResponse(
  value: Record<string, unknown>,
): value is ResponseMessage & Record<string, unknown> {
  if (value.type !== "response" || typeof value.id !== "number") return false;
  if (!("error" in value)) return "result" in value;
  const error = value.error;
  return isRecord(error) && typeof error.code === "string" && typeof error.message === "string";
}
