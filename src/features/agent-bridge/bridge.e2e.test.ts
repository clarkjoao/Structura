import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import "@/infrastructure/i18n";
import "@/features/elements/bootstrap";
import { useDiagramStore } from "@/features/diagram";
import { useIconStore } from "@/features/diagram/store/icon-store";
import { registerBuiltInLanguages } from "@/features/languages/bootstrap";
import { registerBuiltInDiagramKinds } from "@/features/diagram-kinds/bootstrap";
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
});
