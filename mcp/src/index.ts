#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Bridge } from "./bridge.js";
import { registerTools } from "./tools.js";

/**
 * structura-mcp (ADR-0016): an MCP server over stdio that bridges an AI agent to the Structura
 * tab the user opens with the pairing link. Logs go to stderr; stdout is the MCP transport.
 */

const VERSION = "0.1.0";

async function main(): Promise<void> {
  const bridge = new Bridge({
    port: Number(process.env.STRUCTURA_MCP_PORT ?? 7341),
    token: process.env.STRUCTURA_MCP_TOKEN || undefined,
    appUrl: process.env.STRUCTURA_URL ?? "http://localhost:8080/workspace",
    version: VERSION,
  });
  await bridge.start();
  console.error(`[structura-mcp] waiting for Structura on 127.0.0.1:${bridge.port}`);
  console.error(`[structura-mcp] open: ${bridge.pairingUrl}`);

  const server = new McpServer(
    { name: "structura", version: VERSION },
    {
      instructions: [
        "Structura is an architecture diagramming tool open in the user's browser. These tools draw in it through text languages.",
        "Workflow: structura_status (show the link if not connected) → structura_list_languages → structura_get_guide → write the text → structura_validate until clean → structura_render → structura_screenshot to check → fix and render again if needed.",
        "Prefer several focused diagrams over one oversized diagram, and catalog icons (e.g. logos:aws-lambda in Mermaid architecture-beta) over generic boxes.",
      ].join("\n"),
    },
  );
  registerTools(server, bridge);
  await server.connect(new StdioServerTransport());

  const shutdown = () => void bridge.stop().finally(() => process.exit(0));
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((error) => {
  console.error("[structura-mcp]", error);
  process.exit(1);
});
