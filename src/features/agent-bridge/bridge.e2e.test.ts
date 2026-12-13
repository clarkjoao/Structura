import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import "@/infrastructure/i18n";
import "@/features/elements/bootstrap";
import { useDiagramStore } from "@/features/diagram";
import { registerBuiltInLanguages } from "@/features/languages/bootstrap";
import { WebSocket as NodeWebSocket } from "ws";
import { Bridge } from "../../../mcp/src/bridge";
import { connectAgentBridge, disconnectAgentBridge, useAgentBridgeStatus } from "./client";
import { createBridgeHandlers } from "./handlers";

vi.mock("@/features/canvas/layout/layoutScopedNodes", () => ({
  layoutScopedNodes: vi.fn(async () => true),
}));

/**
 * End to end (ADR-0016): the real MCP bridge server and the real tab client and handlers, over a
 * loopback socket, against the real store and languages.
 */
const TOKEN = "e2e-token-0123456789";
let bridge: Bridge;
const navigate = vi.fn();

beforeAll(() => {
  registerBuiltInLanguages();
  // jsdom's Event and Node's WebSocket do not mix; `ws` has the browser's event API.
  vi.stubGlobal("WebSocket", NodeWebSocket);
});

beforeEach(async () => {
  bridge = new Bridge({ port: 0, token: TOKEN, appUrl: "http://localhost:8080/", version: "e2e" });
  await bridge.start();
  connectAgentBridge({ port: bridge.port, token: TOKEN }, createBridgeHandlers(navigate), "e2e");
  await vi.waitFor(() => expect(useAgentBridgeStatus.getState().status).toBe("connected"));
});

afterEach(async () => {
  disconnectAgentBridge();
  await bridge.stop();
  navigate.mockClear();
});

describe("agent bridge end to end", () => {
  it("lists languages and reads a guide in English", async () => {
    const languages = await bridge.call("languages.list", {});
    expect(languages.find((l) => l.id === "mermaid")).toMatchObject({
      label: "Mermaid",
      canParse: true,
    });
    expect((await bridge.call("languages.guide", { language: "mermaid" })).guide).toContain(
      "# Mermaid",
    );
    await expect(bridge.call("languages.guide", { language: "nope" })).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("validates with English messages and fix hints", async () => {
    const { problems } = await bridge.call("languages.validate", {
      language: "mermaid",
      text: 'pie\n  "a": 1',
    });
    expect(problems[0]).toMatchObject({ code: "MMD_UNKNOWN_HEADER", severity: "error", line: 1 });
    expect(problems[0].message).toMatch(/^Not a Mermaid diagram/);
    expect(problems[0].hint).toBeTruthy();
  });

  it("renders into a new diagram, opens it, and reads it back (spec scenario)", async () => {
    const before = Object.keys(useDiagramStore.getState().diagrams).length;
    const result = await bridge.call("diagrams.render", {
      language: "mermaid",
      newDiagramName: "Orders",
      text: 'C4Container\n  Container(api, "API", "Go")\n  ContainerDb(db, "Orders DB", "PostgreSQL")\n  Rel(api, db, "reads", "SQL")',
    });
    expect(result).toMatchObject({
      diagramName: "Orders",
      added: { elements: 2, connections: 1, flows: 0 },
    });
    const state = useDiagramStore.getState();
    expect(Object.keys(state.diagrams)).toHaveLength(before + 1);
    expect(state.activeDiagramId).toBe(result.diagramId);
    expect(navigate).toHaveBeenCalledWith(`/model/${result.diagramId}`);

    const read = await bridge.call("diagrams.get", { id: result.diagramId });
    expect(read.elements.map((e) => e.name).sort()).toEqual(["API", "Orders DB"]);
    expect(read.connections[0]).toMatchObject({ label: "reads", technology: "SQL" });
    const listed = await bridge.call("diagrams.list", {});
    expect(listed.find((d) => d.id === result.diagramId)).toMatchObject({
      elements: 2,
      open: true,
    });
  });

  it("changes nothing when the text has errors, not even creating the diagram", async () => {
    const before = Object.keys(useDiagramStore.getState().diagrams).length;
    const result = await bridge.call("diagrams.render", {
      language: "mermaid",
      newDiagramName: "Broken",
      text: "flowchart LR\n  ??? not a line",
    });
    expect(result.added).toEqual({ elements: 0, connections: 0, flows: 0 });
    expect(result.problems[0].code).toBe("MMD_FLOWCHART_UNPARSED_LINE");
    expect(Object.keys(useDiagramStore.getState().diagrams)).toHaveLength(before);
  });

  it("exports a diagram's flows as Mermaid", async () => {
    const { diagramId } = await bridge.call("diagrams.render", {
      language: "mermaid",
      newDiagramName: "Login",
      text: "sequenceDiagram\n  title: Login\n  User->>API: login",
    });
    const { text } = await bridge.call("diagrams.export", { id: diagramId, language: "mermaid" });
    expect(text).toContain("## Login");
    expect(text).toContain("sequenceDiagram");
    await expect(bridge.call("diagrams.get", { id: "missing" })).rejects.toMatchObject({
      code: "not_found",
    });
  });
});
