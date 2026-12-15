import { create } from "zustand";
import {
  AGENT_BRIDGE_PROTOCOL,
  CLOSE_REPLACED,
  CLOSE_UNAUTHORIZED,
  isBridgeMethod,
  type BridgeError,
  type BridgeMethod,
  type BridgeMethods,
} from "./protocol";
import { bridgeAddress } from "./pairing";

/**
 * The tab's end of the agent bridge (ADR-0016): connects out to the loopback MCP server, says
 * hello with the pairing token, and answers its requests with `handlers`.
 */

export type BridgeStatus =
  "idle" | "connecting" | "connected" | "unauthorized" | "replaced" | "closed";

export const useAgentBridgeStatus = create<{ status: BridgeStatus }>(() => ({ status: "idle" }));
const setStatus = (status: BridgeStatus) => useAgentBridgeStatus.setState({ status });

export type BridgeHandlers = {
  [M in BridgeMethod]: (params: BridgeMethods[M]["params"]) => Promise<BridgeMethods[M]["result"]>;
};

/** A handler's failure, carried back to the agent with its code. */
export class BridgeRequestError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

let socket: WebSocket | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function answer(
  handlers: BridgeHandlers,
  method: BridgeMethod,
  params: unknown,
): Promise<{ result: unknown } | { error: BridgeError }> {
  try {
    // The server built `params` for `method`; each handler validates what it reads.
    const handler = handlers[method] as (p: unknown) => Promise<unknown>;
    return { result: await handler(isRecord(params) ? params : {}) };
  } catch (error) {
    return {
      error: {
        code: error instanceof BridgeRequestError ? error.code : "failed",
        message: error instanceof Error ? error.message : String(error),
      },
    };
  }
}

export function connectAgentBridge(
  pairing: { port: number; token: string },
  handlers: BridgeHandlers,
  appVersion: string,
): () => void {
  disconnectAgentBridge();
  setStatus("connecting");
  const ws = new WebSocket(bridgeAddress(pairing.port));
  socket = ws;

  ws.addEventListener("open", () => {
    ws.send(
      JSON.stringify({
        type: "hello",
        protocol: AGENT_BRIDGE_PROTOCOL,
        token: pairing.token,
        app: { version: appVersion },
      }),
    );
  });
  ws.addEventListener("message", (event) => {
    let message: unknown;
    try {
      message = JSON.parse(String(event.data));
    } catch {
      return;
    }
    if (!isRecord(message)) return;
    if (message.type === "welcome") {
      setStatus("connected");
      return;
    }
    if (message.type !== "request" || typeof message.id !== "number") return;
    const id = message.id;
    if (!isBridgeMethod(message.method)) {
      ws.send(
        JSON.stringify({
          type: "response",
          id,
          error: { code: "unknown_method", message: `Unknown method ${String(message.method)}` },
        }),
      );
      return;
    }
    void answer(handlers, message.method, message.params).then((reply) => {
      if (ws.readyState === WebSocket.OPEN)
        ws.send(JSON.stringify({ type: "response", id, ...reply }));
    });
  });
  ws.addEventListener("close", (event) => {
    if (socket === ws) socket = null;
    setStatus(
      event.code === CLOSE_UNAUTHORIZED
        ? "unauthorized"
        : event.code === CLOSE_REPLACED
          ? "replaced"
          : "closed",
    );
  });
  return () => {
    if (socket === ws) disconnectAgentBridge();
  };
}

export function disconnectAgentBridge(): void {
  const ws = socket;
  socket = null;
  ws?.close();
  setStatus("idle");
}
