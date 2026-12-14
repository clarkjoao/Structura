import { describe, expect, it } from "vitest";
import { toGeneratedGraph } from "./import-graph";

const at = { x: 1, y: 2 };

describe("toGeneratedGraph", () => {
  it("drops what a plugin cannot mean: no key, no position, ends that are not strings", () => {
    const { nodes, edges } = toGeneratedGraph({
      components: [
        null,
        { key: "a", name: "a", x: Number.NaN, y: 0 },
        { name: "no key", ...at },
        { key: "b", ...at, width: "wide", height: Infinity },
      ] as never,
      connections: [
        null,
        { source: "b", target: 3 },
        { source: "b", target: "b", label: 7 },
      ] as never,
    });
    expect(nodes).toEqual([
      { externalId: "b", type: "unknown", name: "b", parentExternalId: null, x: 1, y: 2 },
    ]);
    expect(edges).toEqual([{ sourceExternalId: "b", targetExternalId: "b", label: "" }]);
  });

  it("maps keys, parents, catalog fields and labels to store input", () => {
    const { nodes, edges } = toGeneratedGraph({
      components: [
        { key: "p", name: "orders", type: "panel", width: 300, height: 200, ...at },
        {
          key: "db",
          name: "db",
          type: "aws-database",
          cloudServiceId: "dynamodb",
          technology: "DynamoDB",
          description: "Orders",
          parentKey: "p",
          ...at,
        },
      ],
      connections: [{ source: "db", target: "p" }],
    });
    expect(nodes).toEqual([
      {
        externalId: "p",
        type: "panel",
        name: "orders",
        parentExternalId: null,
        x: 1,
        y: 2,
        width: 300,
        height: 200,
      },
      {
        externalId: "db",
        type: "aws-database",
        name: "db",
        description: "Orders",
        parentExternalId: "p",
        cloudServiceId: "dynamodb",
        technology: "DynamoDB",
        x: 1,
        y: 2,
      },
    ]);
    expect(edges).toEqual([{ sourceExternalId: "db", targetExternalId: "p", label: "" }]);
  });

  it("degrades unsupported types and cuts parent cycles", () => {
    const { nodes } = toGeneratedGraph({
      components: [
        { key: "a", name: "a", type: "endpoint", parentKey: "b", ...at },
        { key: "b", name: "b", type: "panel", parentKey: "a", ...at },
      ],
      connections: [],
    });
    expect(nodes[0]!.type).toBe("unknown");
    expect(nodes.filter((n) => n.parentExternalId !== null)).toHaveLength(1);
  });

  it("keeps text, and the panel kinds it knows (1.12)", () => {
    const { nodes } = toGeneratedGraph({
      components: [
        { key: "t", name: "Solution Architecture", type: "text", ...at },
        { key: "v", name: "VPC", type: "panel", panelKind: "vpc", ...at },
        { key: "m", name: "Moat", type: "panel", panelKind: "moat", ...at },
      ],
      connections: [],
    });
    expect(nodes.map((n) => [n.type, n.name, n.panelKind])).toEqual([
      ["text", "Solution Architecture", undefined],
      ["panel", "VPC", "vpc"],
      ["panel", "Moat", undefined],
    ]);
  });

  it("keeps a process node and its shape (API 1.24); an unknown shape is a rectangle", () => {
    const { nodes } = toGeneratedGraph({
      components: [
        { key: "d", name: "Paid?", type: "process-node", flowShape: "diamond", ...at },
        { key: "u", name: "Odd", type: "process-node", flowShape: "blob", ...at },
        { key: "n", name: "No shape", type: "process-node", ...at },
        { key: "c", name: "Box", type: "container", flowShape: "diamond", ...at },
      ] as never,
      connections: [],
    });
    expect(nodes.map((n) => [n.externalId, n.type, n.flowShape])).toEqual([
      ["d", "process-node", "diamond"],
      ["u", "process-node", "rectangle"],
      ["n", "process-node", "rectangle"],
      ["c", "container", undefined],
    ]);
  });

  it("keeps a table's columns and a connection's technology (API 1.26)", () => {
    const { nodes, edges } = toGeneratedGraph({
      components: [
        {
          key: "t",
          name: "orders",
          type: "db-table",
          columns: [
            { name: "id", dataType: "uuid", primaryKey: true },
            { name: "", dataType: "bad" },
            { name: "customer_id", foreignKey: true, nullable: "yes" },
          ],
          ...at,
        },
        { key: "c", name: "Box", type: "container", columns: [{ name: "x" }], ...at },
      ] as never,
      connections: [{ source: "c", target: "t", technology: "SQL" }],
    });
    expect(nodes[0]).toMatchObject({
      type: "db-table",
      columns: [
        { name: "id", dataType: "uuid", primaryKey: true },
        { name: "customer_id", dataType: "", foreignKey: true },
      ],
    });
    expect(nodes[1].columns).toBeUndefined();
    expect(edges[0].technology).toBe("SQL");
  });

  it("keeps a boundary type that names one, and drops any other (API 1.27)", () => {
    const { nodes } = toGeneratedGraph({
      components: [
        { key: "bc", name: "Orders", type: "panel", boundaryType: "bounded-context", ...at },
        { key: "q", name: "Payments", type: "panel", boundaryType: "quantum", ...at },
        { key: "x", name: "Other", type: "panel", boundaryType: "domain", ...at },
        { key: "n", name: "Number", type: "panel", boundaryType: 3, ...at },
      ] as never,
      connections: [],
    });
    expect(nodes.map((n) => [n.name, n.boundaryType])).toEqual([
      ["Orders", "bounded-context"],
      ["Payments", "quantum"],
      ["Other", undefined],
      ["Number", undefined],
    ]);
  });
});
