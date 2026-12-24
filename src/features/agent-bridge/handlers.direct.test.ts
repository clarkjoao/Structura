import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import "@/infrastructure/i18n";
import "@/features/elements/bootstrap";
import { useDiagramStore } from "@/features/diagram";
import { registerBuiltInLanguages } from "@/features/languages/bootstrap";
import { registerLanguage } from "@/features/languages/registry";
import { registerBuiltInDiagramKinds } from "@/features/diagram-kinds/bootstrap";
import { setCanvasHooks } from "./capture";
import type { DiagramSnapshot } from "@/features/plugins/plugin.types";
import { createBridgeHandlers } from "./handlers";

vi.mock("@/features/canvas/layout/layoutScopedNodes", () => ({
  layoutScopedNodes: vi.fn(async () => true),
}));

const MERMAID =
  'C4Container\n  Container(api, "API", "Go")\n  ContainerDb(db, "Orders DB", "PostgreSQL")\n  Rel(api, db, "reads", "SQL")';

beforeAll(() => {
  registerBuiltInLanguages();
  registerBuiltInDiagramKinds();
  // A language that can only check text: it neither reads nor writes diagrams.
  registerLanguage({
    id: "checkonly",
    label: { text: "Check only" },
    extensions: ["chk"],
    mime: "text/plain",
    detect: () => false,
    validate: (text) =>
      text.includes("BAD")
        ? [{ code: "BAD", severity: "error", message: { text: "bad word" }, line: 1, column: 2 }]
        : [],
    guide: "# guide",
  });
  // Writers: one answers a string, one several files (joined under a `# path` heading each).
  const names = (d: DiagramSnapshot) => d.components.map((c) => c.label).sort();
  const writer = {
    label: { text: "Writer" },
    extensions: ["w"],
    mime: "text/plain",
    detect: () => false,
    validate: () => [],
    guide: "# w",
  };
  registerLanguage({ ...writer, id: "echo", serialize: (d) => names(d).join(",") });
  registerLanguage({
    ...writer,
    id: "files",
    serialize: (d) => [
      { path: "a.txt", content: names(d).join("|"), mime: "text/plain" },
      { path: "b.txt", content: "second", mime: "text/plain" },
    ],
  });
});

afterEach(() => {
  setCanvasHooks(null);
  vi.restoreAllMocks();
});

beforeEach(() => window.history.replaceState({}, "", "/"));

const navigate = (path: string) => window.history.pushState({}, "", path);
const make = () => createBridgeHandlers(navigate);
const diagramCount = () => Object.keys(useDiagramStore.getState().diagrams).length;

describe("agent bridge handlers: input checks", () => {
  it("requires text and a known language", async () => {
    const h = make();
    await expect(
      h["languages.validate"]({ language: "mermaid", text: "  " }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(h["languages.validate"]({ language: "", text: "x" })).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(h["languages.guide"]({ language: "klingon" })).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("names the known languages when one is not found", async () => {
    await expect(make()["languages.guide"]({ language: "klingon" })).rejects.toThrow(/mermaid/);
  });

  it("reads a language's guide", async () => {
    const { guide } = await make()["languages.guide"]({ language: "checkonly" });
    expect(guide).toBe("# guide");
  });

  it("lists languages with what each can do", async () => {
    const list = await make()["languages.list"]({});
    expect(list.find((l) => l.id === "checkonly")).toMatchObject({
      canParse: false,
      canSerialize: false,
      builtIn: true,
    });
  });
});

describe("agent bridge handlers: validation", () => {
  it("reports a language's problems with their position, in English", async () => {
    const { problems } = await make()["languages.validate"]({
      language: "checkonly",
      text: "BAD",
    });
    expect(problems).toEqual([
      { code: "BAD", severity: "error", line: 1, column: 2, message: "bad word" },
    ]);
  });

  it("validates through a kind, and says why a kind that cannot read text is refused", async () => {
    const h = make();
    await expect(
      h["languages.validate"]({ language: "mermaid", text: "x", kind: "nope" }),
    ).rejects.toMatchObject({ code: "not_found" });
    const ok = await h["languages.validate"]({
      language: "mermaid",
      text: "swimlane-beta\n  subgraph Sales\n    a[A]",
      kind: "guided",
    });
    expect(ok.problems.length).toBeGreaterThan(0);
    expect(ok.problems[0]!.code).toMatch(/^KIND_GUIDED_/);
  });
});

describe("agent bridge handlers: reading diagrams", () => {
  it("lists diagrams with their folder name and which one is open", async () => {
    const store = useDiagramStore.getState();
    const folder = store.addFolder("Payments", null);
    const d = useDiagramStore.getState().addDiagram("In folder", "container", undefined, folder.id);
    useDiagramStore.getState().openDiagram(d.id);
    const listed = await make()["diagrams.list"]({});
    const row = listed.find((x) => x.id === d.id)!;
    expect(row).toMatchObject({ name: "In folder", folder: "Payments", open: true });
  });

  it("reads a diagram's elements and connections, and as text on request", async () => {
    const h = make();
    const rendered = await h["diagrams.render"]({
      language: "mermaid",
      text: MERMAID,
      newDiagramName: "Read me",
    });
    const read = await h["diagrams.get"]({ id: rendered.diagramId });
    expect(read.elements.map((e) => e.name).sort()).toEqual(["API", "Orders DB"]);
    expect(read.connections).toHaveLength(1);
    expect(read.connections[0]).toMatchObject({ label: "reads" });
    expect(read.text).toBeUndefined();

    const asText = await h["diagrams.get"]({ id: rendered.diagramId, as: "echo" });
    expect(asText.text).toBe("API,Orders DB");
    const asFiles = await h["diagrams.get"]({ id: rendered.diagramId, as: "files" });
    expect(asFiles.text).toBe("# a.txt\nAPI|Orders DB\n\n# b.txt\nsecond");
  });

  it("refuses a missing id, an unknown diagram, and a language that cannot write", async () => {
    const h = make();
    await expect(h["diagrams.get"]({ id: "" })).rejects.toMatchObject({ code: "invalid" });
    await expect(h["diagrams.get"]({ id: "ghost" })).rejects.toMatchObject({
      code: "not_found",
    });
    const d = useDiagramStore.getState().addDiagram("Plain", "container");
    await expect(h["diagrams.get"]({ id: d.id, as: "checkonly" })).rejects.toMatchObject({
      code: "unsupported",
    });
    await expect(h["diagrams.export"]({ id: d.id, language: "checkonly" })).rejects.toMatchObject({
      code: "unsupported",
    });
  });

  it("exports a diagram as text", async () => {
    const h = make();
    const rendered = await h["diagrams.render"]({
      language: "mermaid",
      text: MERMAID,
      newDiagramName: "Export me",
    });
    const { text } = await h["diagrams.export"]({ id: rendered.diagramId, language: "echo" });
    expect(text).toBe("API,Orders DB");
    const files = await h["diagrams.export"]({ id: rendered.diagramId, language: "files" });
    expect(files.text).toContain("# b.txt\nsecond");
  });
});

describe("agent bridge handlers: rendering", () => {
  it("creates a named diagram, opens it and reports what was added", async () => {
    const before = diagramCount();
    const result = await make()["diagrams.render"]({
      language: "mermaid",
      text: MERMAID,
      newDiagramName: "  Fresh  ",
    });
    expect(diagramCount()).toBe(before + 1);
    expect(result.diagramName).toBe("Fresh");
    expect(result.added).toEqual({ elements: 2, connections: 1, flows: 0 });
    expect(useDiagramStore.getState().activeDiagramId).toBe(result.diagramId);
    expect(window.location.pathname).toBe(`/model/${result.diagramId}`);
  });

  it("changes nothing when the text has errors, not even a new diagram", async () => {
    const before = diagramCount();
    const result = await make()["diagrams.render"]({
      language: "checkonly",
      text: "BAD",
      newDiagramName: "Never made",
    });
    expect(diagramCount()).toBe(before);
    expect(result.added).toEqual({ elements: 0, connections: 0, flows: 0 });
    expect(result.diagramId).toBe("");
    expect(result.diagramName).toBe("Never made");
    expect(result.problems[0]).toMatchObject({ severity: "error" });
  });

  it("fails clearly when the language cannot import", async () => {
    await expect(
      make()["diagrams.render"]({ language: "checkonly", text: "fine", newDiagramName: "X" }),
    ).rejects.toMatchObject({ code: "failed" });
  });

  it("draws into an existing diagram when asked", async () => {
    const h = make();
    const first = await h["diagrams.render"]({
      language: "mermaid",
      text: MERMAID,
      newDiagramName: "Target",
    });
    const second = await h["diagrams.render"]({
      language: "mermaid",
      text: MERMAID,
      diagramId: first.diagramId,
    });
    expect(second.diagramId).toBe(first.diagramId);
    const read = await h["diagrams.get"]({ id: first.diagramId });
    expect(read.elements).toHaveLength(4);
  });

  it("returns a proposal instead of a plain result when review is requested", async () => {
    const result = await make()["diagrams.render"]({
      language: "mermaid",
      text: MERMAID,
      newDiagramName: "Reviewed",
      review: "propose",
    });
    expect(result.proposal).toBeDefined();
  });

  it("refuses to render a kind's text into a diagram of another kind", async () => {
    const plain = useDiagramStore.getState().addDiagram("Plain", "container");
    await expect(
      make()["diagrams.render"]({
        language: "mermaid",
        kind: "guided",
        diagramId: plain.id,
        text: "swimlane-beta\n  subgraph Sales\n    a[A]\n  end",
      }),
    ).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("agent bridge handlers: screenshots", () => {
  const png = new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });

  async function shot() {
    const d = useDiagramStore.getState().addDiagram("Shot", "container");
    return { d, h: make() };
  }

  it("says at once that a host without screenshots cannot take one", async () => {
    const d = useDiagramStore.getState().addDiagram("Shot", "container");
    const h = createBridgeHandlers(navigate, { screenshots: false });
    await expect(h["diagrams.screenshot"]({ id: d.id })).rejects.toMatchObject({
      code: "unsupported",
    });
  });

  it("explains that a background tab cannot be drawn", async () => {
    const { d, h } = await shot();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await expect(h["diagrams.screenshot"]({ id: d.id })).rejects.toThrow(/background/);
  });

  it("returns the canvas capture as base64 PNG data", async () => {
    const { d, h } = await shot();
    const capture = vi.fn(async () => png);
    setCanvasHooks({ fit: vi.fn(), capture });
    const result = await h["diagrams.screenshot"]({ id: d.id });
    expect(capture).toHaveBeenCalledTimes(1);
    expect(result.png).toBe(btoa(String.fromCharCode(137, 80, 78, 71)));
  });

  it("fails when the capture itself fails", async () => {
    const { d, h } = await shot();
    setCanvasHooks({
      fit: vi.fn(),
      capture: async () => {
        throw new Error("no paint");
      },
    });
    await expect(h["diagrams.screenshot"]({ id: d.id })).rejects.toThrow("no paint");
  });
});
