import { create } from "zustand";
import {
  AGENT_BRIDGE_PROTOCOL,
  CLOSE_INCOMPATIBLE,
  CLOSE_REPLACED,
  CLOSE_UNAUTHORIZED,
  HOST_API_VERSION,
  hostApiCompatible,
  isBridgeMethod,
} from "./protocol";
import {
  ALL_SCOPES,
  createHostApi,
  HostRequestError,
  type HostApi,
  type HostHandlers,
} from "@/features/host-api/api";
import { bridgeAddress } from "./pairing";

/**
 * The tab's end of the agent bridge (ADR-0016): connects out to the loopback MCP server, says
 * hello with the pairing token, and answers its requests with `handlers`.
 */

export type BridgeStatus =
  "idle" | "connecting" | "connected" | "unauthorized" | "replaced" | "incompatible" | "closed";

export const useAgentBridgeStatus = create<{ status: BridgeStatus }>(() => ({ status: "idle" }));
const setStatus = (status: BridgeStatus) => useAgentBridgeStatus.setState({ status });

export type BridgeHandlers = HostHandlers;

/** A handler's failure, carried back to the agent with its code. */
export const BridgeRequestError = HostRequestError;

let socket: WebSocket | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function connectAgentBridge(
  pairing: { port: number; token: string },
  handlers: BridgeHandlers,
  appVersion: string,
): () => void {
  disconnectAgentBridge();
  setStatus("connecting");
  // A pairing the user opened themselves is granted every scope (ADR-0018).
  const api: HostApi = createHostApi(handlers);
  const ws = new WebSocket(bridgeAddress(pairing.port));
  socket = ws;

  ws.addEventListener("open", () => {
    ws.send(
      JSON.stringify({
        type: "hello",
        protocol: AGENT_BRIDGE_PROTOCOL,
        token: pairing.token,
        app: { version: appVersion },
        hostApi: HOST_API_VERSION,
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
      // A server that expects another host API major cannot be served: say so, do not guess.
      if (!hostApiCompatible(typeof message.hostApi === "string" ? message.hostApi : undefined)) {
        ws.close(CLOSE_INCOMPATIBLE, "Incompatible host API");
        return;
      }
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
    void api.answer(message.method, message.params, ALL_SCOPES).then((reply) => {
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
          : event.code === CLOSE_INCOMPATIBLE
            ? "incompatible"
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
