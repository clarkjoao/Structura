import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Bridge } from "./bridge.js";
import { registerTools } from "./tools.js";
import {
  AGENT_BRIDGE_PROTOCOL,
  CLOSE_REPLACED,
  CLOSE_UNAUTHORIZED,
  parsePairing,
} from "./protocol.js";

const TOKEN = "test-token-0123456789";
let bridge: Bridge;

async function startBridge(timeoutMs?: number) {
  bridge = new Bridge({
    port: 0,
    token: TOKEN,
    appUrl: "http://localhost:8080/workspace",
    version: "test",
    ...(timeoutMs ? { timeoutMs } : {}),
  });
  await bridge.start();
}

/** A fake Structura tab: says hello and answers with `answer`. */
function tab(
  answer: (method: string, params: unknown) => unknown = () => ({}),
  token = TOKEN,
): Promise<{ socket: WebSocket; closed: Promise<number> }> {
  return new Promise((resolve) => {
    const socket = new WebSocket(`ws://127.0.0.1:${bridge.port}`);
    const closed = new Promise<number>((r) => socket.on("close", (code) => r(code)));
    socket.on("open", () =>
      socket.send(
        JSON.stringify({
          type: "hello",
          protocol: AGENT_BRIDGE_PROTOCOL,
          token,
          app: { version: "t" },
        }),
      ),
    );
    socket.on("message", (raw) => {
      const message = JSON.parse(String(raw));
      if (message.type === "welcome") resolve({ socket, closed });
      if (message.type === "request") {
        const result = answer(message.method, message.params);
        socket.send(
          JSON.stringify(
            result instanceof Error
              ? {
                  type: "response",
                  id: message.id,
                  error: { code: "not_found", message: result.message },
                }
              : { type: "response", id: message.id, result },
          ),
        );
      }
    });
    socket.on("close", () => resolve({ socket, closed }));
  });
}

afterEach(async () => {
  await bridge?.stop();
});

describe("bridge (ADR-0016)", () => {
  it("pairs through a link that carries the port and token", async () => {
    await startBridge();
    const url = new URL(bridge.pairingUrl);
    expect(url.hostname).toBe("localhost");
    expect(parsePairing(url.searchParams.get("agent"))).toEqual({
      port: bridge.port,
      token: TOKEN,
    });
  });

  it("closes a tab with the wrong token (spec scenario)", async () => {
    await startBridge();
    const { closed } = await tab(undefined, "wrong-token-0123456789");
    expect(await closed).toBe(CLOSE_UNAUTHORIZED);
    expect(bridge.connected).toBe(false);
  });

  it("forwards a request and returns the tab's answer, or its error", async () => {
    await startBridge();
    await tab((method, params) =>
      method === "languages.guide"
        ? { guide: `# ${(params as { language: string }).language}` }
        : new Error("nope"),
    );
    expect(bridge.connected).toBe(true);
    await expect(bridge.call("languages.guide", { language: "mermaid" })).resolves.toEqual({
      guide: "# mermaid",
    });
    await expect(bridge.call("diagrams.get", { id: "x" })).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("keeps the newest tab", async () => {
    await startBridge();
    const first = await tab(() => ({ guide: "first" }));
    await tab(() => ({ guide: "second" }));
    expect(await first.closed).toBe(CLOSE_REPLACED);
    await expect(bridge.call("languages.guide", { language: "x" })).resolves.toEqual({
      guide: "second",
    });
  });

  it("times out a tab that does not answer", async () => {
    await startBridge(50);
    const silent = new WebSocket(`ws://127.0.0.1:${bridge.port}`);
    await new Promise<void>((resolve) => {
      silent.on("open", () =>
        silent.send(
          JSON.stringify({ type: "hello", protocol: 1, token: TOKEN, app: { version: "t" } }),
        ),
      );
      silent.on("message", () => resolve());
    });
    await expect(bridge.call("diagrams.list", {})).rejects.toMatchObject({ code: "timeout" });
    silent.close();
  });
});

describe("tools", () => {
  async function client() {
    const server = new McpServer({ name: "structura", version: "test" });
    registerTools(server, bridge);
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const mcp = new Client({ name: "test", version: "1" });
    await mcp.connect(b);
    return mcp;
  }

  it("answers every tool with the pairing link while no tab is connected (spec scenario)", async () => {
    await startBridge();
    const mcp = await client();
    const result = await mcp.callTool({
      name: "structura_render",
      arguments: { language: "mermaid", text: "flowchart LR" },
    });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain(`agent=${bridge.port}.${TOKEN}`);
  });

  it("renders through the tab and reports what was added", async () => {
    await startBridge();
    await tab((method) =>
      method === "diagrams.render"
        ? {
            diagramId: "d1",
            diagramName: "Orders",
            added: { elements: 3, connections: 2, flows: 0 },
            problems: [],
            warnings: [],
          }
        : {},
    );
    const mcp = await client();
    const result = await mcp.callTool({
      name: "structura_render",
      arguments: { language: "mermaid", text: "C4Container", newDiagramName: "Orders" },
    });
    expect(result.isError).toBeFalsy();
    expect(JSON.stringify(result.content)).toContain("3 elements, 2 connections");
  });

  it("lists every tool", async () => {
    await startBridge();
    const mcp = await client();
    const { tools } = await mcp.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "structura_add_icon",
      "structura_export",
      "structura_get_diagram",
      "structura_get_guide",
      "structura_list_diagrams",
      "structura_list_languages",
      "structura_render",
      "structura_screenshot",
      "structura_status",
      "structura_validate",
    ]);
  });
});
