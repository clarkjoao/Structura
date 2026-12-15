import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import "@/infrastructure/i18n";
import "@/features/elements/bootstrap";
import { useDiagramStore } from "@/features/diagram";
import { useIconStore } from "@/features/diagram/store/icon-store";
import { useLLMStore } from "@/features/llm";
import { useAgentReviewPolicy } from "@/features/host-api/review-policy";
import { registerBuiltInLanguages } from "@/features/languages/bootstrap";
import { registerBuiltInDiagramKinds } from "@/features/diagram-kinds/bootstrap";
import { WebSocket as NodeWebSocket, WebSocketServer } from "ws";
import { createHostApi, sessionWith } from "@/features/host-api/api";
import { createDirectTransport } from "@/features/host-api/direct";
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
// Routes like the app would, so the handlers see the URL change they wait for.
const navigate = vi.fn((path: string) => window.history.pushState({}, "", path));

beforeAll(() => {
  registerBuiltInLanguages();
  registerBuiltInDiagramKinds();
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

  it("renders several views in a row, each into its own diagram, while the page follows the URL", async () => {
    // What the workspace page does: the active diagram follows the URL it shows. A render that
    // opened its diagram before routing had its import land in the previous diagram.
    const unsubscribe = useDiagramStore.subscribe((state) => {
      const id = window.location.pathname.split("/")[2];
      if (id && state.diagrams[id] && state.activeDiagramId !== id) state.openDiagram(id);
    });
    try {
      const first = await bridge.call("diagrams.render", {
        language: "mermaid",
        newDiagramName: "First",
        text: "flowchart LR\n  a[A] --> b[B]",
      });
      const second = await bridge.call("diagrams.render", {
        language: "mermaid",
        newDiagramName: "Second",
        text: "flowchart LR\n  c[C] --> d[D]\n  d --> e[E]",
      });
      const names = (id: string) =>
        Object.values(useDiagramStore.getState().diagrams[id].snapshot.components)
          .map((c) => c.name)
          .sort();
      expect(names(first.diagramId)).toEqual(["A", "B"]);
      expect(names(second.diagramId)).toEqual(["C", "D", "E"]);
    } finally {
      unsubscribe();
    }
  });

  describe("rendering into a diagram kind (ADR-0017)", () => {
    const VALUE_STREAM = [
      "swimlane-beta LR",
      "  subgraph Customer",
      "    order([Places order])",
      "    receive([Receives order])",
      "  end",
      "  subgraph Warehouse",
      "    pick[Pick items]",
      "    ship[Ship]",
      "  end",
      "  order --> pick --> ship --> receive",
    ].join("\n");

    it("draws a value stream as a new guided journey (spec scenario)", async () => {
      const result = await bridge.call("diagrams.render", {
        language: "mermaid",
        kind: "guided",
        newDiagramName: "Checkout — Value stream",
        text: VALUE_STREAM,
      });
      expect(result.problems).toEqual([]);
      const diagram = useDiagramStore.getState().diagrams[result.diagramId]!;
      expect(diagram).toMatchObject({ name: "Checkout — Value stream", kind: "guided" });
      expect(useDiagramStore.getState().activeDiagramId).toBe(result.diagramId);
      const names = Object.values(diagram.snapshot.components).map((c) => c.name);
      // The text's lanes only: a new journey does not start from the blank template's lanes.
      expect(names).toEqual(
        expect.arrayContaining([
          "Customer",
          "Warehouse",
          "Places order",
          "Pick items",
          "Ship",
          "Receives order",
        ]),
      );
      expect(names).not.toContain("Lane 1");
      // The text's start is the journey's start, in its lane, and the only one.
      const steps = Object.values(diagram.snapshot.components);
      const starts = steps.filter((c) => "flowShape" in c && c.flowShape === "start");
      expect(starts.map((c) => c.name)).toEqual(["Places order"]);
      expect(result.added.elements).toBe(names.length);
    });

    it("validates as the kind reads, and creates nothing on errors (spec scenario)", async () => {
      // A lane with no `end`.
      const broken = "swimlane-beta\n  subgraph Sales\n    a[A]";
      const checked = await bridge.call("languages.validate", {
        language: "mermaid",
        kind: "guided",
        text: broken,
      });
      expect(checked.problems.length).toBeGreaterThan(0);
      expect(checked.problems[0]).toMatchObject({ severity: "error" });
      expect(checked.problems[0].code).toMatch(/^KIND_GUIDED_/);

      const before = Object.keys(useDiagramStore.getState().diagrams).length;
      const result = await bridge.call("diagrams.render", {
        language: "mermaid",
        kind: "guided",
        newDiagramName: "Broken journey",
        text: broken,
      });
      expect(result.added).toEqual({ elements: 0, connections: 0, flows: 0 });
      expect(result.problems.length).toBeGreaterThan(0);
      expect(Object.keys(useDiagramStore.getState().diagrams)).toHaveLength(before);
    });

    it("refuses a kind that does not exist", async () => {
      await expect(
        bridge.call("diagrams.render", {
          language: "mermaid",
          kind: "nope",
          newDiagramName: "X",
          text: VALUE_STREAM,
        }),
      ).rejects.toMatchObject({ code: "not_found" });
    });
  });

  describe("icons from agents (ADR-0017)", () => {
    beforeEach(() => useIconStore.setState({ icons: {} }));

    it("stores only the sanitized markup (spec scenario)", async () => {
      const result = await bridge.call("icons.add", {
        name: "core-banking",
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="alert(1)"><script>alert(2)</script><rect width="10" height="10"/></svg>',
      });
      expect(result).toMatchObject({ name: "core-banking", created: true });
      const icon = useIconStore.getState().icons[result.id]!;
      expect(icon.source.kind).toBe("svg");
      const markup = icon.source.kind === "svg" ? icon.source.svgContent : "";
      expect(markup).toContain("<rect");
      expect(markup).not.toMatch(/script|onload/i);
    });

    it("returns an icon already named so, unchanged (spec scenario)", async () => {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect/></svg>';
      const first = await bridge.call("icons.add", { name: "core-banking", svg });
      const second = await bridge.call("icons.add", {
        name: "Core-Banking",
        svg: svg.replace("<rect/>", "<circle r='1'/>"),
      });
      expect(second).toEqual({ id: first.id, name: "core-banking", created: false });
      expect(Object.keys(useIconStore.getState().icons)).toEqual([first.id]);
    });

    it("draws an element with an icon the agent added, by name", async () => {
      await bridge.call("icons.add", {
        name: "core-banking",
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect/></svg>',
      });
      const iconId = Object.keys(useIconStore.getState().icons)[0];
      const result = await bridge.call("diagrams.render", {
        language: "mermaid",
        newDiagramName: "Bank",
        text: "architecture-beta\n  service cb(icon:core-banking)[Core Banking]",
      });
      const components = Object.values(
        useDiagramStore.getState().diagrams[result.diagramId]!.snapshot.components,
      );
      expect(components.find((c) => c.name === "Core Banking")?.customIconId).toBe(iconId);
      expect(result.warnings).toEqual([]);
    });

    it("refuses markup that is not an SVG, or too large", async () => {
      await expect(
        bridge.call("icons.add", { name: "x", svg: "<html><body/></html>" }),
      ).rejects.toMatchObject({ code: "invalid" });
      const huge = `<svg xmlns="http://www.w3.org/2000/svg">${"<g/>".repeat(20_000)}</svg>`;
      await expect(bridge.call("icons.add", { name: "y", svg: huge })).rejects.toMatchObject({
        code: "invalid",
      });
      expect(useIconStore.getState().icons).toEqual({});
    });
  });

  describe("transports of the host API (ADR-0018)", () => {
    const TEXT =
      'C4Container\n  Container(api, "API", "Go")\n  ContainerDb(db, "Orders DB", "PostgreSQL")\n  Rel(api, db, "reads", "SQL")';

    it("answers the same through the direct transport and the WebSocket (spec scenario)", async () => {
      const { diagramId } = await bridge.call("diagrams.render", {
        language: "mermaid",
        newDiagramName: "Orders",
        text: TEXT,
      });
      const direct = createDirectTransport(
        createHostApi(createBridgeHandlers(navigate)),
        sessionWith("read"),
      );
      expect(await direct.request("diagrams.get", { id: diagramId })).toEqual(
        await bridge.call("diagrams.get", { id: diagramId }),
      );
      expect(await direct.request("diagrams.list", {})).toEqual(
        await bridge.call("diagrams.list", {}),
      );
    });

    it("refuses a render without the draw scope and changes nothing (spec scenario)", async () => {
      const before = Object.keys(useDiagramStore.getState().diagrams).length;
      const direct = createDirectTransport(
        createHostApi(createBridgeHandlers(navigate)),
        sessionWith("read", "icons", "screenshot"),
      );
      await expect(
        direct.request("diagrams.render", { language: "mermaid", newDiagramName: "X", text: TEXT }),
      ).rejects.toMatchObject({ code: "forbidden" });
      expect(Object.keys(useDiagramStore.getState().diagrams)).toHaveLength(before);
    });

    it("refuses a server that expects another host API major", async () => {
      disconnectAgentBridge();
      const server = new WebSocketServer({ port: 0, host: "127.0.0.1" });
      await new Promise<void>((resolve) => server.on("listening", () => resolve()));
      const port = (server.address() as { port: number }).port;
      server.on("connection", (socket) => {
        socket.on("message", () =>
          socket.send(
            JSON.stringify({ type: "welcome", server: { version: "x" }, hostApi: "2.0.0" }),
          ),
        );
      });
      try {
        connectAgentBridge({ port, token: TOKEN }, createBridgeHandlers(navigate), "e2e");
        await vi.waitFor(() => expect(useAgentBridgeStatus.getState().status).toBe("incompatible"));
      } finally {
        disconnectAgentBridge();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });
  });

  describe("review of what agents draw (ADR-0018)", () => {
    const TEXT =
      'C4Container\n  Container(api, "API", "Go")\n  ContainerDb(db, "Orders DB", "PostgreSQL")\n  Rel(api, db, "reads", "SQL")';
    const SEQUENCE = "sequenceDiagram\n  participant A\n  participant B\n  A->>B: hello";
    const diagramOf = (id: string) => useDiagramStore.getState().diagrams[id]!;
    const suggestion = (id: string) =>
      useLLMStore.getState().pendingSuggestions.find((s) => s.id === id);

    beforeEach(() => {
      useLLMStore.setState({ pendingSuggestions: [], pendingPreviews: [] });
      useAgentReviewPolicy.getState().setRequireReview(false);
    });

    it("applies as one undo step by default, with nothing pending", async () => {
      const result = await bridge.call("diagrams.render", {
        language: "mermaid",
        newDiagramName: "Applied",
        text: TEXT,
      });
      expect(result.proposal).toBeUndefined();
      expect(useLLMStore.getState().pendingSuggestions).toEqual([]);
    });

    it("leaves what it drew marked with Keep / Discard when asked to propose", async () => {
      const result = await bridge.call("diagrams.render", {
        language: "mermaid",
        newDiagramName: "Proposed",
        text: TEXT,
        review: "propose",
      });
      const id = result.proposal!.suggestionId;
      expect(suggestion(id)?.status).toBe("pending");
      const preview = useLLMStore.getState().pendingPreviews.find((p) => p.suggestionId === id)!;
      expect([...preview.nodeIds].sort()).toEqual(
        Object.keys(diagramOf(result.diagramId).snapshot.components).sort(),
      );
      expect(preview.edgeIds).toHaveLength(1);
      expect(preview.discardable).toBe(true);
    });

    it("keeps it: the elements stay and the mark goes", async () => {
      const result = await bridge.call("diagrams.render", {
        language: "mermaid",
        newDiagramName: "Kept",
        text: TEXT,
        review: "propose",
      });
      useLLMStore.getState().acceptSuggestion(result.proposal!.suggestionId);
      expect(suggestion(result.proposal!.suggestionId)?.status).toBe("accepted");
      expect(useLLMStore.getState().pendingPreviews).toEqual([]);
      expect(Object.keys(diagramOf(result.diagramId).snapshot.components)).toHaveLength(2);
    });

    it("discards exactly what it added, as one undo step (spec scenario)", async () => {
      const result = await bridge.call("diagrams.render", {
        language: "mermaid",
        newDiagramName: "Discarded",
        text: TEXT,
        review: "propose",
      });
      useLLMStore.getState().rejectSuggestion(result.proposal!.suggestionId);
      await vi.waitFor(() =>
        expect(suggestion(result.proposal!.suggestionId)?.status).toBe("rejected"),
      );
      const after = diagramOf(result.diagramId).snapshot;
      expect(Object.keys(after.components)).toEqual([]);
      expect(Object.keys(after.connections)).toEqual([]);
      // One step: a single undo brings the whole proposal back.
      useDiagramStore.getState().undo();
      expect(Object.keys(diagramOf(result.diagramId).snapshot.components)).toHaveLength(2);
      expect(Object.keys(diagramOf(result.diagramId).snapshot.connections)).toHaveLength(1);
    });

    it("leaves what the user drew meanwhile when it discards", async () => {
      const first = await bridge.call("diagrams.render", {
        language: "mermaid",
        newDiagramName: "Meanwhile",
        text: TEXT,
        review: "apply",
      });
      const second = await bridge.call("diagrams.render", {
        language: "mermaid",
        diagramId: first.diagramId,
        text: 'C4Container\n  Container(extra, "Extra", "Go")',
        review: "propose",
      });
      useLLMStore.getState().rejectSuggestion(second.proposal!.suggestionId);
      await vi.waitFor(() =>
        expect(suggestion(second.proposal!.suggestionId)?.status).toBe("rejected"),
      );
      const names = Object.values(diagramOf(first.diagramId).snapshot.components).map(
        (c) => c.name,
      );
      expect(names.sort()).toEqual(["API", "Orders DB"]);
    });

    it("proposes whatever the caller asked when the user requires review (spec scenario)", async () => {
      useAgentReviewPolicy.getState().setRequireReview(true);
      const result = await bridge.call("diagrams.render", {
        language: "mermaid",
        newDiagramName: "Required",
        text: TEXT,
        review: "apply",
      });
      expect(result.proposal).toBeDefined();
      expect(suggestion(result.proposal!.suggestionId)?.status).toBe("pending");
    });

    it("proposes a recorded flow too, and discards it with the rest", async () => {
      const result = await bridge.call("diagrams.render", {
        language: "mermaid",
        newDiagramName: "Flow",
        text: SEQUENCE,
        review: "propose",
      });
      expect(Object.keys(diagramOf(result.diagramId).snapshot.flows)).toHaveLength(1);
      useLLMStore.getState().rejectSuggestion(result.proposal!.suggestionId);
      await vi.waitFor(() =>
        expect(suggestion(result.proposal!.suggestionId)?.status).toBe("rejected"),
      );
      expect(Object.keys(diagramOf(result.diagramId).snapshot.flows)).toEqual([]);
      expect(Object.keys(diagramOf(result.diagramId).snapshot.components)).toEqual([]);
    });

    it("proposes a guided journey and discards it", async () => {
      const result = await bridge.call("diagrams.render", {
        language: "mermaid",
        kind: "guided",
        newDiagramName: "Journey",
        review: "propose",
        text: "swimlane-beta LR\n  subgraph a [Customer]\n    s([Start])\n  end\n  subgraph b [Shop]\n    p[Pick]\n  end\n  s --> p",
      });
      expect(result.proposal).toBeDefined();
      const before = Object.keys(diagramOf(result.diagramId).snapshot.components).length;
      expect(before).toBeGreaterThan(0);
      useLLMStore.getState().rejectSuggestion(result.proposal!.suggestionId);
      await vi.waitFor(() =>
        expect(suggestion(result.proposal!.suggestionId)?.status).toBe("rejected"),
      );
      expect(Object.keys(diagramOf(result.diagramId).snapshot.components)).toEqual([]);
    });

    it("proposes nothing for a render that adds nothing", async () => {
      const result = await bridge.call("diagrams.render", {
        language: "mermaid",
        newDiagramName: "Broken",
        text: "flowchart LR\n  ??? not a line",
        review: "propose",
      });
      expect(result.proposal).toBeUndefined();
    });
  });
});
