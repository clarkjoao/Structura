import { describe, expect, it } from "vitest";
import { readCalm } from "../src/calm/read";
import { toGraph } from "../src/calm/import";
import { availableViews, IMPLICIT_SYSTEM, viewOf } from "../src/calm/view";

/** A person uses shop (a system of web + api); api reads a database and calls payments (another system). */
const doc = {
  nodes: [
    { "unique-id": "buyer", "node-type": "actor", name: "Buyer" },
    { "unique-id": "shop", "node-type": "system", name: "Shop" },
    { "unique-id": "web", "node-type": "webclient", name: "Web" },
    { "unique-id": "api", "node-type": "service", name: "API" },
    { "unique-id": "auth", "node-type": "service", name: "Auth" },
    { "unique-id": "db", "node-type": "database", name: "DB" },
    { "unique-id": "payments", "node-type": "system", name: "Payments" },
  ],
  relationships: [
    {
      "unique-id": "shop-parts",
      "relationship-type": { "composed-of": { container: "shop", nodes: ["web", "api", "db"] } },
    },
    {
      "unique-id": "api-parts",
      "relationship-type": { "composed-of": { container: "api", nodes: ["auth"] } },
    },
    {
      "unique-id": "buyer-web",
      description: "Browses",
      "relationship-type": { interacts: { actor: "buyer", nodes: ["web"] } },
    },
    {
      "unique-id": "web-api",
      description: "Calls",
      protocol: "HTTPS",
      "relationship-type": {
        connects: { source: { node: "web" }, destination: { node: "api" } },
      },
    },
    {
      "unique-id": "auth-pay",
      description: "Charges",
      "relationship-type": {
        connects: { source: { node: "auth" }, destination: { node: "payments" } },
      },
    },
    {
      "unique-id": "api-db",
      "relationship-type": {
        connects: { source: { node: "api" }, destination: { node: "db" } },
      },
    },
  ],
};
const read = readCalm(JSON.stringify(doc));
const ids = (result: ReturnType<typeof viewOf>) =>
  result.read.nodes.map((n) => n["unique-id"]).sort();
const arrows = (result: ReturnType<typeof viewOf>) =>
  toGraph(result.read, { x: 0, y: 0 })
    .connections.map((c) => `${c.source}>${c.target}`)
    .sort();

describe("C4 views of a CALM architecture", () => {
  it("all is the architecture as written", () => {
    expect(viewOf(read, { level: "all" }).read).toBe(read);
  });

  it("Context shows people and systems, with the arrows lifted to them", () => {
    const result = viewOf(read, { level: "context" });
    expect(ids(result)).toEqual(["buyer", "payments", "shop"]);
    // buyer→web becomes buyer→shop; auth→payments becomes shop→payments; web→api and api→db vanish.
    expect(arrows(result)).toEqual(["buyer>shop", "shop>payments"]);
  });

  it("Container opens one system: its containers, with the outside lifted", () => {
    const result = viewOf(read, { level: "container", scope: "shop" });
    expect(result.scope).toBe("shop");
    expect(ids(result)).toEqual(["api", "buyer", "db", "payments", "shop", "web"]);
    expect(arrows(result)).toEqual(["api>db", "api>payments", "buyer>web", "web>api"]);
    const web = toGraph(result.read, { x: 0, y: 0 }).components.find((c) => c.key === "web");
    expect(web?.parentKey).toBe("shop");
  });

  it("Component opens one container, beside the rest of its system", () => {
    const result = viewOf(read, { level: "component", scope: "api" });
    expect(result.scope).toBe("api");
    expect(ids(result)).toContain("auth");
    expect(arrows(result)).toContain("auth>payments");
    const graph = toGraph(result.read, { x: 0, y: 0 });
    expect(graph.components.find((c) => c.key === "auth")?.parentKey).toBe("api");
    expect(graph.components.find((c) => c.key === "api")?.parentKey).toBe("shop");
  });

  it("lists what each level can be opened on, and falls back to the first", () => {
    const result = viewOf(read, { level: "container", scope: "nope" });
    expect(result.scopes.container.map((s) => s.id)).toEqual(["shop"]);
    expect(result.scopes.component.map((s) => s.id)).toEqual(["api"]);
    expect(result.scope).toBe("shop");
  });

  it("puts containers no system holds in one implicit system", () => {
    const loose = readCalm(
      JSON.stringify({
        nodes: [
          { "unique-id": "a", "node-type": "service", name: "A" },
          { "unique-id": "b", "node-type": "database", name: "B" },
          { "unique-id": "k", "node-type": "ecosystem", name: "Cluster" },
          { "unique-id": "c", "node-type": "service", name: "C" },
        ],
        relationships: [
          {
            "unique-id": "k-parts",
            "relationship-type": { "composed-of": { container: "k", nodes: ["c"] } },
          },
          {
            "unique-id": "a-b",
            "relationship-type": {
              connects: { source: { node: "a" }, destination: { node: "b" } },
            },
          },
        ],
      }),
    );
    const context = viewOf(loose, { level: "context" });
    expect(ids(context)).toEqual([IMPLICIT_SYSTEM]);
    const container = viewOf(loose, { level: "container" });
    expect(container.scope).toBe(IMPLICIT_SYSTEM);
    // The ecosystem is skipped: its child is a container of the implicit system, like the rest.
    expect(ids(container)).toEqual(["__implicit-system__", "a", "b", "c"]);
  });

  it("merges arrows that end on one pair and keeps a lone arrow's words", () => {
    const merged = viewOf(
      readCalm(
        JSON.stringify({
          nodes: [
            { "unique-id": "s1", "node-type": "system", name: "S1" },
            { "unique-id": "s2", "node-type": "system", name: "S2" },
            { "unique-id": "x", "node-type": "service", name: "X" },
            { "unique-id": "y", "node-type": "service", name: "Y" },
          ],
          relationships: [
            {
              "unique-id": "p1",
              "relationship-type": { "composed-of": { container: "s1", nodes: ["x", "y"] } },
            },
            {
              "unique-id": "r1",
              description: "One",
              "relationship-type": {
                connects: { source: { node: "x" }, destination: { node: "s2" } },
              },
            },
            {
              "unique-id": "r2",
              description: "Two",
              "relationship-type": {
                connects: { source: { node: "y" }, destination: { node: "s2" } },
              },
            },
          ],
        }),
      ),
      { level: "context" },
    );
    const connections = toGraph(merged.read, { x: 0, y: 0 }).connections;
    expect(connections).toHaveLength(1);
    expect(connections[0].label).toBeUndefined();
  });

  it("offers a level only when the JSON has what it reads (CALM has no marker that switches C4 on)", () => {
    expect(availableViews(read)).toEqual({ context: true, container: true, component: true });
    const flat = readCalm(
      JSON.stringify({ nodes: [{ "unique-id": "a", "node-type": "actor", name: "A" }] }),
    );
    expect(availableViews(flat)).toEqual({ context: true, container: false, component: false });
    const technologyOnly = readCalm(
      JSON.stringify({ nodes: [{ "unique-id": "n", "node-type": "network", name: "N" }] }),
    );
    expect(Object.values(availableViews(technologyOnly)).some(Boolean)).toBe(false);
    expect(Object.values(availableViews(readCalm("not json"))).some(Boolean)).toBe(false);
  });
});
