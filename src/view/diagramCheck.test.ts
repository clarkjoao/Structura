import { describe, expect, it } from "vitest";
import { SEED_DIAGRAMS } from "@/fixtures/seeds";
import { diagramProblems, isDiagram, validateDiagram } from "./diagramCheck";
import * as library from "./index";

const seeds = Object.entries(SEED_DIAGRAMS);
const diagram = seeds[0]![1];

/** A deep copy a test can break without touching the seed. */
const copy = (): Record<string, unknown> => JSON.parse(JSON.stringify(diagram));

describe("diagramProblems", () => {
  it.each(seeds)("finds nothing wrong with the seed diagram %s", (_id, seed) => {
    expect(diagramProblems(seed)).toEqual([]);
  });

  it.each([null, undefined, 3, "text", [], true])("rejects %j as not an object", (input) => {
    expect(diagramProblems(input)).toEqual(["expected an object"]);
  });

  it("names a missing snapshot, components or connections", () => {
    expect(diagramProblems({})).toContain("`snapshot` is missing");
    const noComponents = copy();
    (noComponents["snapshot"] as Record<string, unknown>)["components"] = undefined;
    expect(diagramProblems(noComponents)).toContain("`snapshot.components` is missing");
    const noConnections = copy();
    (noConnections["snapshot"] as Record<string, unknown>)["connections"] = [];
    expect(diagramProblems(noConnections)).toContain("`snapshot.connections` is missing");
  });

  it("names a component that is not an object or has no type", () => {
    const broken = copy();
    const components = (broken["snapshot"] as { components: Record<string, unknown> }).components;
    components["not-object"] = null;
    components["no-type"] = { id: "no-type" };
    const problems = diagramProblems(broken);
    expect(problems).toContain("`snapshot.components.not-object` is not an object");
    expect(problems).toContain("`snapshot.components.no-type` has no `type`");
  });

  it("names a connection that is not an object or lacks an end", () => {
    const broken = copy();
    const connections = (broken["snapshot"] as { connections: Record<string, unknown> })
      .connections;
    connections["not-object"] = 4;
    connections["no-ends"] = { id: "no-ends", sourceId: "a" };
    const problems = diagramProblems(broken);
    expect(problems).toContain("`snapshot.connections.not-object` is not an object");
    expect(problems).toContain("`snapshot.connections.no-ends` has no `sourceId` or `targetId`");
  });

  it("names missing or malformed layouts, but not a component that has none", () => {
    const noNodeLayouts = copy();
    delete noNodeLayouts["nodeLayouts"];
    expect(diagramProblems(noNodeLayouts)).toContain("`nodeLayouts` is missing");

    const badNode = copy();
    (badNode["nodeLayouts"] as Record<string, unknown>)["x1"] = { x: "left", y: 0 };
    (badNode["nodeLayouts"] as Record<string, unknown>)["x2"] = null;
    expect(diagramProblems(badNode)).toEqual([
      "`nodeLayouts.x1` has no numeric `x` and `y`",
      "`nodeLayouts.x2` has no numeric `x` and `y`",
    ]);

    const noEdgeLayouts = copy();
    delete noEdgeLayouts["edgeLayouts"];
    expect(diagramProblems(noEdgeLayouts)).toContain("`edgeLayouts` is missing");

    const badEdge = copy();
    (badEdge["edgeLayouts"] as Record<string, unknown>)["e1"] = "straight";
    expect(diagramProblems(badEdge)).toEqual(["`edgeLayouts.e1` is not an object"]);

    const unplaced = copy();
    unplaced["nodeLayouts"] = {};
    expect(diagramProblems(unplaced)).toEqual([]);
  });

  it("stops at twenty findings, wherever they are", () => {
    const components: Record<string, unknown> = {};
    for (let i = 0; i < 60; i += 1) components[`c${i}`] = null;
    expect(
      diagramProblems({
        snapshot: { components, connections: {} },
        nodeLayouts: {},
        edgeLayouts: {},
      }),
    ).toHaveLength(20);

    const connections: Record<string, unknown> = {};
    for (let i = 0; i < 60; i += 1) connections[`k${i}`] = {};
    expect(
      diagramProblems({
        snapshot: { components: {}, connections },
        nodeLayouts: {},
        edgeLayouts: {},
      }),
    ).toHaveLength(20);

    const nodeLayouts: Record<string, unknown> = {};
    for (let i = 0; i < 60; i += 1) nodeLayouts[`n${i}`] = {};
    expect(
      diagramProblems({
        snapshot: { components: {}, connections: {} },
        nodeLayouts,
        edgeLayouts: {},
      }),
    ).toHaveLength(20);

    const edgeLayouts: Record<string, unknown> = {};
    for (let i = 0; i < 60; i += 1) edgeLayouts[`e${i}`] = 1;
    expect(
      diagramProblems({
        snapshot: { components: {}, connections: {} },
        nodeLayouts: {},
        edgeLayouts,
      }),
    ).toHaveLength(20);
  });
});

describe("validateDiagram, the host's check before it sends", () => {
  it("hands back the typed diagram when it is one", () => {
    const result = validateDiagram(diagram);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.diagram).toBe(diagram);
    expect(isDiagram(diagram)).toBe(true);
  });

  it("hands back every problem when it is not", () => {
    const result = validateDiagram({ snapshot: {} });
    expect(result).toEqual({
      ok: false,
      problems: [
        "`snapshot.components` is missing",
        "`snapshot.connections` is missing",
        "`nodeLayouts` is missing",
        "`edgeLayouts` is missing",
      ],
    });
    expect(isDiagram({ snapshot: {} })).toBe(false);
  });

  it("is part of the package's public surface, from both entries", async () => {
    expect(library.validateDiagram).toBe(validateDiagram);
    expect(library.isDiagram).toBe(isDiagram);
    const mount = await import("./mount");
    expect(mount.validateDiagram).toBe(validateDiagram);
  });
});
