import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { toCalm } from "../src/calm/export";
import { readCalm } from "../src/calm/read";
import { viewOf } from "../src/calm/view";
import { forgetImport, recallImport, setStorage } from "../src/remember";
import { calmLanguage, looksLikeCalm } from "../src/language";
import { setHostLayout } from "../src/layout";
import type {
  DiagramSnapshot,
  ImportContext,
  ImportResult,
  PluginComponentSnapshot,
  PluginLayout,
} from "../src/types/plugin.types";

const fixture = readFileSync(
  new URL("./fixtures/conference-signup-with-flow.arch.json", import.meta.url),
  "utf8",
);
const ctx: ImportContext = {
  existingComponents: {},
  existingConnections: {},
  anchor: { x: 100, y: 50 },
};
const codes = (source: string) =>
  (calmLanguage.validate(source) as Array<{ code: string; severity: string }>).map((p) => p.code);
const parse = (source: string) => calmLanguage.parse!(source, ctx) as Promise<ImportResult>;

/** A stand-in for `api.layout`: each element in a row, so placement is deterministic. */
const stubLayout: PluginLayout = {
  arrange: async () => ({ boxes: {} }),
  place: async ({ graph }) => ({
    boxes: Object.fromEntries(
      graph.components.map((c, i) => [c.key, { x: i * 10, y: 0, width: 200, height: 100 }]),
    ),
  }),
};
afterEach(() => setHostLayout(undefined));

describe("CALM recognition", () => {
  it("recognises a CALM architecture with or without $schema, and nothing else", () => {
    expect(looksLikeCalm(fixture)).toBe(true);
    expect(looksLikeCalm('{ "nodes": [ { "unique-id": "a", "node-type": "service" } ] }')).toBe(
      true,
    );
    expect(
      looksLikeCalm('{ "$schema": "https://calm.finos.org/release/1.3/meta/calm.json" }'),
    ).toBe(true);
    expect(looksLikeCalm('{ "name": "package", "version": "1" }')).toBe(false);
    expect(looksLikeCalm("apiVersion: opscr.dev/v1")).toBe(false);
    expect(looksLikeCalm("")).toBe(false);
  });
});

describe("CALM validation", () => {
  it("accepts the FINOS getting-started example", () => {
    expect(calmLanguage.validate(fixture)).toEqual([]);
  });

  it("locates invalid JSON", () => {
    const [problem] = calmLanguage.validate(
      '{\n  "nodes": [\n    { "unique-id": "a" },\n  ]\n}',
    ) as Array<{ code: string; line?: number }>;
    expect(problem.code).toBe("CALM_INVALID_JSON");
    expect(problem.line).toBeGreaterThan(0);
  });

  it("reports a missing field with the node's line, a duplicate id, and an unknown node", () => {
    const source = JSON.stringify(
      {
        nodes: [
          { "unique-id": "a", "node-type": "service", name: "A" },
          { "unique-id": "a", "node-type": "service", name: "A2", description: "d" },
          { "unique-id": "b", name: "B", description: "d" },
        ],
        relationships: [
          {
            "unique-id": "r",
            "relationship-type": {
              connects: { source: { node: "a" }, destination: { node: "ghost" } },
            },
          },
          { "unique-id": "bad", "relationship-type": {} },
        ],
      },
      null,
      2,
    );
    const problems = calmLanguage.validate(source) as Array<{
      code: string;
      severity: string;
      line?: number;
    }>;
    expect(problems.map((p) => p.code).sort()).toEqual(
      [
        "CALM_DUPLICATE_ID",
        "CALM_NODE_FIELD",
        "CALM_NODE_FIELD",
        "CALM_RELATIONSHIP_TYPE",
        "CALM_UNKNOWN_NODE",
      ].sort(),
    );
    const missingDescription = problems.find(
      (p) => p.code === "CALM_NODE_FIELD" && p.severity === "warning",
    );
    expect(missingDescription?.line).toBeGreaterThan(1);
  });

  it("reports containment loops, nodes in two containers, unknown protocols and flows that point nowhere", () => {
    const node = (id: string, type = "service") => ({
      "unique-id": id,
      "node-type": type,
      name: id,
      description: id,
    });
    const source = JSON.stringify({
      nodes: [node("a"), node("b"), node("c", "weird-type")],
      relationships: [
        {
          "unique-id": "ab",
          "relationship-type": { "composed-of": { container: "a", nodes: ["b"] } },
        },
        {
          "unique-id": "ba",
          "relationship-type": { "composed-of": { container: "b", nodes: ["a"] } },
        },
        {
          "unique-id": "cb",
          "relationship-type": { "deployed-in": { container: "c", nodes: ["b"] } },
        },
        {
          "unique-id": "x",
          protocol: "CARRIER-PIGEON",
          "relationship-type": { connects: { source: { node: "a" }, destination: { node: "c" } } },
        },
        { "unique-id": "opt", "relationship-type": { options: [] } },
      ],
      flows: [
        {
          "unique-id": "f",
          name: "F",
          description: "d",
          transitions: [
            { "relationship-unique-id": "nope", "sequence-number": 1, description: "t" },
          ],
        },
      ],
    });
    expect(new Set(codes(source))).toEqual(
      new Set([
        "CALM_CONTAINMENT_CYCLE",
        "CALM_MANY_CONTAINERS",
        "CALM_UNKNOWN_PROTOCOL",
        "CALM_UNKNOWN_NODE_TYPE",
        "CALM_OPTIONS_NOT_DRAWN",
        "CALM_UNKNOWN_RELATIONSHIP",
        "CALM_FLOW_TRANSITIONS",
      ]),
    );
  });

  it("says what is empty, and what is not an object", () => {
    expect(codes("{}")).toEqual(["CALM_EMPTY"]);
    expect(codes("[]")).toEqual(["CALM_NOT_AN_OBJECT"]);
  });
});

describe("CALM import", () => {
  it("draws the getting-started example: types, containment, connections with protocols, and the flow", async () => {
    setHostLayout(stubLayout);
    const result = await parse(fixture);
    const byKey = Object.fromEntries(result.components.map((c) => [c.key, c]));
    expect(byKey["conference-website"]).toMatchObject({
      type: "container",
      technology: "Web client",
    });
    expect(byKey["load-balancer"]).toMatchObject({
      type: "container",
      technology: "Network",
      parentKey: "k8s-cluster",
    });
    expect(byKey["attendees"]).toMatchObject({ type: "container", parentKey: "k8s-cluster" });
    expect(byKey["attendees-store"]).toMatchObject({ type: "process-node", flowShape: "cylinder" });
    expect(byKey["k8s-cluster"]).toMatchObject({
      type: "panel",
      boundaryType: "system",
      width: 200,
    });
    expect(byKey["conference-website"].parentKey).toBeUndefined();
    // Only the top level is at the anchor; a child's box is relative to its panel.
    expect(byKey["conference-website"].x).toBe(100);
    expect(byKey["attendees"].x).not.toBeGreaterThanOrEqual(100);

    expect(result.connections.map((c) => [c.source, c.target, c.technology, c.label])).toEqual([
      ["conference-website", "load-balancer", "HTTPS", "Request attendee details"],
      ["load-balancer", "attendees", "mTLS", "Forward"],
      ["attendees", "attendees-store", "JDBC", "Store or request attendee details"],
    ]);
    expect(result.flows).toHaveLength(1);
    expect(result.flows![0]).toMatchObject({ name: "Conference Signup Flow" });
    expect(result.flows![0].steps.map((s) => s.connectionKey)).toEqual([
      "conference-website-load-balancer",
      "load-balancer-attendees",
      "attendees-attendees-store",
    ]);
    expect(result.warnings.join(" ")).toContain("Controls and interfaces are not drawn");
  });

  it("draws interacts as one connection per node, and drops what names no node", async () => {
    setHostLayout(stubLayout);
    const node = (id: string, type: string) => ({
      "unique-id": id,
      "node-type": type,
      name: id,
      description: id,
    });
    const result = await parse(
      JSON.stringify({
        nodes: [node("who", "actor"), node("a", "service"), node("b", "service")],
        relationships: [
          {
            "unique-id": "use",
            description: "uses",
            "relationship-type": { interacts: { actor: "who", nodes: ["a", "b", "ghost"] } },
          },
        ],
      }),
    );
    expect(result.components.find((c) => c.key === "who")).toMatchObject({ type: "person" });
    expect(result.connections.map((c) => [c.key, c.source, c.target])).toEqual([
      ["use#1", "who", "a"],
      ["use#2", "who", "b"],
    ]);
  });

  it("reads nothing from text that is not CALM, and says why", async () => {
    const result = await parse("{ not json");
    expect(result.components).toEqual([]);
    expect(result.warnings[0]).toContain("Not valid JSON");
  });
});

/** The import result as the diagram the host would hold, for the way back. */
function snapshotOf(result: ImportResult): DiagramSnapshot {
  const components: PluginComponentSnapshot[] = result.components.map((c) => ({
    id: c.key,
    type: c.type ?? "unknown",
    label: c.name,
    description: c.description ?? "",
    parentId: c.parentKey ?? null,
    position: null,
    size: null,
    tags: [],
    serviceId: null,
    cloudServiceId: null,
    technology: c.technology ?? null,
    linkedDiagramId: null,
    boundaryType: c.boundaryType ?? null,
  }));
  return {
    id: "d",
    name: "d",
    description: null,
    components,
    connections: result.connections.map((c) => ({
      id: c.key ?? `${c.source}-${c.target}`,
      sourceId: c.source,
      targetId: c.target,
      label: c.label ?? "",
      description: null,
      technology: c.technology ?? null,
    })),
    flows: (result.flows ?? []).map((f) => ({
      id: f.name,
      name: f.name,
      description: f.description ?? null,
      entryStepId: f.entryKey ?? null,
      steps: f.steps.map((s) => ({
        id: s.key,
        kind: "action" as const,
        title: s.title ?? null,
        componentId: null,
        connectionId: s.connectionKey ?? null,
        note: null,
        description: null,
        payload: null,
        payloadDirection: s.payloadDirection ?? null,
        duration: null,
        isAsync: false,
        next: s.next ?? null,
        branches: [],
        conditionKind: null,
        conditionLabel: null,
      })),
    })),
  };
}

describe("remembering the last import", () => {
  const memory = new Map<string, unknown>();
  afterEach(() => {
    setStorage(undefined);
    memory.clear();
  });

  it("recognises the JSON by the names of what it drew, and nothing else", async () => {
    setStorage({
      get: async <T>(key: string) => (memory.get(key) as T | undefined) ?? null,
      set: async <T>(key: string, value: T) => void memory.set(key, value),
      remove: async (key: string) => void memory.delete(key),
    });
    setHostLayout(stubLayout);
    const result = await parse(fixture);
    const names = result.components.map((c) => c.name);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await recallImport([...names].reverse())).toBe(fixture);
    expect(await recallImport([...names, "Another"])).toBeNull();
    // Starting from the diagram forgets it.
    await forgetImport();
    expect(await recallImport(names)).toBeNull();
  });

  it("recalls nothing without storage", async () => {
    expect(await recallImport(["Conference Website"])).toBeNull();
  });
});

describe("CALM export", () => {
  it("writes the drawn example back as valid CALM that keeps its structure", async () => {
    setHostLayout(stubLayout);
    const text = toCalm(snapshotOf(await parse(fixture)));
    expect(calmLanguage.validate(text)).toEqual([]);
    expect(looksLikeCalm(text)).toBe(true);
    const doc = JSON.parse(text) as {
      nodes: Array<{ "unique-id": string; "node-type": string }>;
      relationships: Array<{ "relationship-type": Record<string, unknown>; protocol?: string }>;
      flows: Array<{ transitions: unknown[] }>;
    };
    expect(doc.nodes.map((n) => [n["unique-id"], n["node-type"]])).toEqual([
      ["conference-website", "webclient"],
      ["load-balancer", "network"],
      ["attendees-service", "service"],
      ["attendees-store", "service"],
      ["kubernetes-cluster", "system"],
    ]);
    const kinds = doc.relationships.map((r) => Object.keys(r["relationship-type"])[0]);
    expect(kinds.filter((k) => k === "connects")).toHaveLength(3);
    expect(kinds).toContain("composed-of");
    expect(doc.relationships.filter((r) => r.protocol).map((r) => r.protocol)).toEqual([
      "HTTPS",
      "mTLS",
      "JDBC",
    ]);
    expect(doc.flows[0].transitions).toHaveLength(3);
  });

  it("keeps through a drawing what a C4 view needs: systems, and a container that holds parts", async () => {
    setHostLayout(stubLayout);
    const shop = readFileSync(new URL("./fixtures/shop-c4.arch.json", import.meta.url), "utf8");
    const back = toCalm(snapshotOf(await parse(shop)));
    const view = viewOf(readCalm(back), { level: "component" });
    expect(view.scopes.container.map((s) => s.id)).toEqual(["shop"]);
    expect(view.scopes.component.map((s) => s.id)).toEqual(["api"]);
    expect(view.read.nodes.map((n) => n["unique-id"])).toContain("auth");
  });

  it("writes an actor's connection as interacts, a database as database, and keeps names unique", () => {
    const component = (id: string, type: string, label: string): PluginComponentSnapshot => ({
      id,
      type,
      label,
      description: "",
      parentId: null,
      position: null,
      size: null,
      tags: [],
      serviceId: null,
      cloudServiceId: null,
      technology: null,
      linkedDiagramId: null,
    });
    const text = toCalm({
      id: "d",
      name: "d",
      description: null,
      components: [
        component("1", "person", "User"),
        component("2", "db-table", "Orders"),
        component("3", "container", "Orders"),
      ],
      connections: [
        {
          id: "c1",
          sourceId: "1",
          targetId: "3",
          label: "uses",
          description: null,
          technology: "Carrier pigeon",
        },
        {
          id: "c2",
          sourceId: "3",
          targetId: "2",
          label: "",
          description: null,
          technology: "jdbc",
        },
      ],
    });
    const doc = JSON.parse(text) as {
      nodes: Array<Record<string, string>>;
      relationships: Array<Record<string, unknown>>;
    };
    expect(doc.nodes.map((n) => [n["unique-id"], n["node-type"]])).toEqual([
      ["user", "actor"],
      ["orders", "database"],
      ["orders-2", "service"],
    ]);
    expect(doc.relationships[0]).toMatchObject({
      "relationship-type": { interacts: { actor: "user", nodes: ["orders-2"] } },
      metadata: { technology: "Carrier pigeon" },
    });
    expect(doc.relationships[1]).toMatchObject({ protocol: "JDBC" });
    expect(calmLanguage.validate(text)).toEqual([]);
  });
});
