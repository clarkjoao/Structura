import { describe, expect, it } from "vitest";
import {
  buildPreviewDiagram,
  changedComponentIds,
  connectionKeys,
  PREVIEW_DIAGRAM_ID,
} from "./build-diagram";
import {
  ARRANGE,
  BLOCKED,
  LEGEND,
  LOAD_GRAPH,
  PROBE,
  SEARCH,
  SELECT,
  THEME,
  readEmbedMessage,
  type PreviewGraph,
} from "./protocol";

const graph: PreviewGraph = {
  components: [
    {
      key: "BoundedContext/orders",
      name: "orders",
      type: "panel",
      x: 0,
      y: 0,
      width: 400,
      height: 300,
    },
    {
      key: "Application/api",
      name: "api",
      type: "aws-compute",
      cloudServiceId: "lambda",
      parentKey: "BoundedContext/orders",
      x: 40,
      y: 40,
    },
    {
      key: "Database/db",
      name: "db",
      type: "aws-database",
      cloudServiceId: "dynamodb",
      x: 600,
      y: 0,
    },
  ],
  connections: [{ source: "Application/api", target: "Database/db", label: "writes" }],
};

describe("readEmbedMessage", () => {
  it("reads an arrange choice, normalising its settings like a diagram's", () => {
    expect(
      readEmbedMessage({
        type: ARRANGE,
        arrange: {
          mode: "automatic",
          settings: { density: "compact", refNeighborColumns: 99, references: "rules", x: 1 },
        },
      }),
    ).toEqual({
      type: ARRANGE,
      arrange: { mode: "automatic", settings: { density: "compact", refNeighborColumns: 6 } },
    });
    // Defaults only, or the arrangement's own mode: nothing to keep.
    expect(
      readEmbedMessage({
        type: ARRANGE,
        arrange: { mode: "manual", settings: { mode: "automatic" } },
      }),
    ).toEqual({ type: ARRANGE, arrange: { mode: "manual" } });
    expect(readEmbedMessage({ type: ARRANGE, arrange: { mode: "always" } })).toBeNull();
    expect(readEmbedMessage({ type: ARRANGE })).toBeNull();
  });

  it("carries an arrange choice on a graph, and ignores a malformed one", () => {
    const posted = { type: LOAD_GRAPH, components: [], connections: [] };
    expect(readEmbedMessage({ ...posted, arrange: { mode: "automatic" } })).toEqual({
      type: LOAD_GRAPH,
      graph: { components: [], connections: [] },
      arrange: { mode: "automatic" },
    });
    expect(readEmbedMessage({ ...posted, arrange: "automatic" })).toEqual({
      type: LOAD_GRAPH,
      graph: { components: [], connections: [] },
    });
  });

  it("reads an element to select, or none, and rejects a malformed one", () => {
    const element = { kind: "connection", key: "a->b:calls#0" };
    expect(readEmbedMessage({ type: SELECT, element })).toEqual({ type: SELECT, element });
    expect(readEmbedMessage({ type: SELECT, element: null })).toEqual({
      type: SELECT,
      element: null,
    });
    expect(readEmbedMessage({ type: SELECT, element: { kind: "edge", key: "x" } })).toBeNull();
    expect(readEmbedMessage({ type: SELECT })).toBeNull();
  });

  it("reads a graph and a theme", () => {
    expect(readEmbedMessage({ type: LOAD_GRAPH, components: [], connections: [] })).toEqual({
      type: LOAD_GRAPH,
      graph: { components: [], connections: [] },
    });
    expect(readEmbedMessage({ type: THEME, theme: "dark" })).toEqual({
      type: THEME,
      theme: "dark",
    });
  });

  it("ignores anything else", () => {
    for (const data of [
      null,
      "x",
      { type: "OTHER" },
      { type: THEME, theme: "blue" },
      { type: LOAD_GRAPH },
    ]) {
      expect(readEmbedMessage(data)).toBeNull();
    }
  });
});

describe("buildPreviewDiagram", () => {
  it("draws the graph with stable ids, nesting and catalog services", () => {
    const diagram = buildPreviewDiagram(graph);
    expect(diagram.id).toBe(PREVIEW_DIAGRAM_ID);
    const { components, connections } = diagram.snapshot;
    expect(Object.keys(components).sort()).toEqual([
      "Application/api",
      "BoundedContext/orders",
      "Database/db",
    ]);
    expect(components["Application/api"]).toMatchObject({
      parentId: "BoundedContext/orders",
      cloudServiceId: "lambda",
    });
    expect(diagram.nodeLayouts["Database/db"]).toMatchObject({ elementId: "Database/db", x: 600 });
    expect(Object.values(connections)).toMatchObject([
      { sourceId: "Application/api", targetId: "Database/db", label: "writes" },
    ]);
  });

  it("gives the same ids to the same graph every time", () => {
    const a = buildPreviewDiagram(graph);
    const b = buildPreviewDiagram(graph);
    expect(Object.keys(b.snapshot.components)).toEqual(Object.keys(a.snapshot.components));
    expect(Object.keys(b.snapshot.connections)).toEqual(Object.keys(a.snapshot.connections));
  });
});

describe("changedComponentIds", () => {
  const graph = (over: { name?: string; x?: number; extra?: boolean; edge?: boolean } = {}) => ({
    components: [
      { key: "a", name: over.name ?? "a", type: "container", x: over.x ?? 0, y: 0 },
      { key: "b", name: "b", type: "container", x: 300, y: 0 },
      ...(over.extra ? [{ key: "c", name: "c", type: "container", x: 600, y: 0 }] : []),
    ],
    connections: over.edge ? [{ source: "a", target: "b", label: "calls" }] : [],
  });

  it("is empty for the first graph and for moves only", () => {
    expect(changedComponentIds(null, graph())).toEqual([]);
    expect(changedComponentIds(graph(), graph({ x: 50 }))).toEqual([]);
  });

  it("names new and edited components and the ends of new connections", () => {
    expect(changedComponentIds(graph(), graph({ extra: true }))).toEqual(["c"]);
    expect(changedComponentIds(graph(), graph({ name: "renamed" }))).toEqual(["a"]);
    expect(changedComponentIds(graph(), graph({ edge: true })).sort()).toEqual(["a", "b"]);
  });
});

describe("connectionKeys", () => {
  it("numbers repeats and names the canvas edges the same way", () => {
    const connections = [
      { source: "Application/api", target: "Database/db" },
      { source: "Application/api", target: "Database/db" },
      { source: "Application/api", target: "Database/db", label: "writes" },
    ];
    const keys = connectionKeys(connections);
    expect(keys).toEqual([
      "Application/api->Database/db:#0",
      "Application/api->Database/db:#1",
      "Application/api->Database/db:writes#0",
    ]);
    const diagram = buildPreviewDiagram({ ...graph, connections });
    expect(Object.keys(diagram.snapshot.connections).sort()).toEqual([...keys].sort());
  });
});

describe("search request", () => {
  it("reads the host's request to open the element search", () => {
    expect(readEmbedMessage({ type: SEARCH })).toEqual({ type: SEARCH });
    expect(readEmbedMessage({ type: PROBE })).toEqual({ type: PROBE });
  });
});

describe("legend", () => {
  it("reads the host's legend mode, and ignores a malformed one", () => {
    for (const mode of ["open", "collapsed", "off"] as const) {
      expect(readEmbedMessage({ type: LEGEND, mode })).toEqual({ type: LEGEND, mode });
    }
    expect(readEmbedMessage({ type: LEGEND, mode: "maybe" })).toBeNull();
    expect(readEmbedMessage({ type: LEGEND })).toBeNull();
  });
});

describe("blocked", () => {
  it("reads why the host has no picture, with a few problems", () => {
    expect(
      readEmbedMessage({ type: BLOCKED, reason: "errors", errors: 2, problems: ["a.yaml:3 x", 4] }),
    ).toEqual({ type: BLOCKED, reason: "errors", errors: 2, problems: ["a.yaml:3 x"] });
    expect(readEmbedMessage({ type: BLOCKED, reason: "parse" })).toEqual({
      type: BLOCKED,
      reason: "parse",
      errors: 0,
      problems: [],
    });
  });
});
