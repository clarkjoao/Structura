import { describe, expect, it } from "vitest";
import type { Component, Connection, Diagram } from "@/features/diagram";
import { exportStructurizr, dslString } from "./export-structurizr";
import { looksLikeStructurizrDsl, parseStructurizrDsl } from "./import-structurizr";

function el(partial: Partial<Component> & Pick<Component, "id" | "type" | "name">): Component {
  return { description: "", parentId: null, ...partial } as Component;
}

function diagramOf(components: Component[], connections: Connection[] = []): Diagram {
  return {
    id: "d1",
    name: "Shop",
    description: "The shop",
    level: "container",
    createdAt: 0,
    updatedAt: 0,
    snapshot: {
      components: Object.fromEntries(components.map((c) => [c.id, c])),
      connections: Object.fromEntries(connections.map((c) => [c.id, c])),
      flows: {},
      iconLibrary: {},
    },
    nodeLayouts: {},
    edgeLayouts: {},
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

const sample = diagramOf(
  [
    el({ id: "u", type: "person", name: "Customer", description: "Buys things" }),
    el({ id: "s", type: "system", name: "Shop System", description: "Sells" }),
    el({ id: "w", type: "container", name: "Web App", parentId: "s", technology: "React" }),
    el({ id: "a", type: "container", name: "API", parentId: "s", technology: "Node" }),
    el({ id: "c", type: "component", name: "Orders", parentId: "a", technology: "Express" }),
    el({ id: "n", type: "note", name: "A note" }),
  ],
  [
    { id: "c1", sourceId: "u", targetId: "w", label: "Uses", technology: "HTTPS" },
    { id: "c2", sourceId: "w", targetId: "a", label: 'Calls "API"' },
    { id: "c3", sourceId: "s", targetId: "w", label: "contains" },
    { id: "c4", sourceId: "u", targetId: "n", label: "to a note" },
  ],
);

describe("exportStructurizr", () => {
  const dsl = exportStructurizr(sample);

  it("writes the workspace, model and views", () => {
    expect(dsl).toContain('workspace "Shop" "The shop" {');
    expect(dsl).toContain("model {");
    expect(dsl).toContain("views {");
    expect(dsl).toContain('Customer = person "Customer" "Buys things"');
    expect(dsl).toContain('Shop_System = softwareSystem "Shop System" "Sells" {');
    expect(dsl).toContain('Web_App = container "Web App" "" "React"');
    expect(dsl).toContain('Orders = component "Orders" "" "Express"');
  });

  it("writes relationships with escaped text and drops the inexpressible ones", () => {
    expect(dsl).toContain('Customer -> Web_App "Uses" "HTTPS"');
    expect(dsl).toContain('Web_App -> API "Calls \\"API\\""');
    expect(dsl).not.toContain("Shop_System -> Web_App");
    expect(dsl).toContain("// Left out: 1 element(s)");
    expect(dsl).toContain("2 relationship(s)");
  });

  it("writes a view per level", () => {
    expect(dsl).toContain('systemLandscape "SystemLandscape"');
    expect(dsl).toContain('systemContext Shop_System "Shop_System_Context"');
    expect(dsl).toContain('container Shop_System "Shop_System_Containers"');
    expect(dsl).toContain('component API "API_Components"');
  });

  it("puts an orphan container and component under synthetic parents", () => {
    const out = exportStructurizr(
      diagramOf([
        el({ id: "x", type: "container", name: "Loose" }),
        el({ id: "y", type: "component", name: "Piece" }),
      ]),
    );
    expect(out).toContain('Unassigned = softwareSystem "Unassigned"');
    expect(out).toContain('container "Loose"');
    expect(out).toContain('component "Piece"');
    const back = parseStructurizrDsl(out);
    expect(back.components.map((c) => c.name).sort()).toEqual([
      "Loose",
      "Piece",
      "Unassigned",
      "Unassigned",
    ]);
  });

  it("keeps identifiers unique and valid", () => {
    const out = exportStructurizr(
      diagramOf([
        el({ id: "1", type: "person", name: "Ana" }),
        el({ id: "2", type: "person", name: "Ana" }),
        el({ id: "3", type: "person", name: "9 lives" }),
      ]),
    );
    expect(out).toContain('Ana = person "Ana"');
    expect(out).toContain('Ana_2 = person "Ana"');
    expect(out).toContain('e_9_lives = person "9 lives"');
  });

  it("flattens line breaks in strings", () => {
    expect(dslString("a\nb \\ c")).toBe('"a b \\\\ c"');
  });
});

describe("parseStructurizrDsl", () => {
  it("round-trips what it exports", () => {
    const result = parseStructurizrDsl(exportStructurizr(sample));
    const byName = Object.fromEntries(result.components.map((c) => [c.name, c]));
    expect(result.components).toHaveLength(5);
    expect(byName.Customer.type).toBe("person");
    expect(byName.Customer.description).toBe("Buys things");
    expect(byName["Shop System"].type).toBe("system");
    expect(byName["Web App"].parentId).toBe(byName["Shop System"].id);
    expect(byName["Web App"]).toMatchObject({ technology: "React" });
    expect(byName.Orders.parentId).toBe(byName.API.id);
    expect(result.connections).toHaveLength(2);
    const uses = result.connections.find((c) => c.label === "Uses");
    expect(uses).toMatchObject({
      sourceId: byName.Customer.id,
      targetId: byName["Web App"].id,
      technology: "HTTPS",
    });
    expect(result.connections.some((c) => c.label === 'Calls "API"')).toBe(true);
    expect(result.layouts.map((l) => l.elementId)).toEqual(result.components.map((c) => c.id));
  });

  it("reads hand-written DSL: comments, forward refs, this, tags, groups, unknown sections", () => {
    const src = `
      /* header */
      workspace "W" {
        !identifiers hierarchical
        model {
          # a comment
          user = person "User" "Someone"
          group "Core" {
            sys = softwareSystem "Sys" "Desc" "Tag1,Tag2" {
              db = container "DB" "Store" "Postgres" {
                this -> user "Notifies"
              }
              api = container "API" // trailing
            }
          }
          user -> sys.api "Calls" "REST"
          user -> missing "Nope"
          sys.api -> sys.db "Reads"
          deploymentEnvironment "Live" {
            deploymentNode "x"
          }
        }
        views {
          systemContext sys "ctx" {
            include *
          }
        }
        styles {
        }
      }`;
    const result = parseStructurizrDsl(src);
    const byName = Object.fromEntries(result.components.map((c) => [c.name, c]));
    expect(Object.keys(byName).sort()).toEqual(["API", "DB", "Sys", "User"]);
    expect(byName.Sys.tags).toEqual(["Tag1", "Tag2"]);
    expect(byName.DB).toMatchObject({ technology: "Postgres", parentId: byName.Sys.id });
    expect(result.connections.map((c) => c.label).sort()).toEqual(["Calls", "Notifies", "Reads"]);
    expect(result.skipped).toContain("structurizr:views");
    expect(result.skipped).toContain("structurizr:deploymentEnvironment");
    expect(result.skipped.some((s) => s.includes("missing"))).toBe(true);
  });

  it("imports a misplaced element at the top level instead of dropping it", () => {
    const result = parseStructurizrDsl(
      'workspace {\n model {\n p = person "P" {\n c = container "C"\n }\n }\n}',
    );
    const c = result.components.find((x) => x.name === "C");
    expect(c?.parentId).toBeNull();
  });

  it("never throws on garbage", () => {
    for (const junk of ["", "}}}{{{", 'workspace "unterminated', "model { -> -> }", "\u0000"]) {
      expect(() => parseStructurizrDsl(junk)).not.toThrow();
    }
    expect(parseStructurizrDsl("").components).toEqual([]);
  });

  it("centres the import on the paste point", () => {
    const result = parseStructurizrDsl('workspace {\n model {\n a = person "A"\n }\n}', {
      x: 1000,
      y: 500,
    });
    const layout = result.layouts[0];
    expect(layout.x + (layout.width ?? 0) / 2).toBeCloseTo(1000);
    expect(layout.y + (layout.height ?? 0) / 2).toBeCloseTo(500);
  });
});

describe("looksLikeStructurizrDsl", () => {
  it("claims a workspace and nothing else", () => {
    expect(looksLikeStructurizrDsl('// hi\nworkspace "X" {\n}')).toBe(true);
    expect(looksLikeStructurizrDsl("flowchart LR\n a --> b")).toBe(false);
    expect(looksLikeStructurizrDsl("<mxGraphModel/>")).toBe(false);
    expect(looksLikeStructurizrDsl("workspace is a word")).toBe(false);
  });
});
