import { describe, expect, it } from "vitest";
import "@/infrastructure/i18n";
import { readC4 } from "./c4";

const at = { anchor: { x: 0, y: 0 } };

describe("C4 (ADR-0015)", () => {
  it("reads a container with its technology and a relationship (spec scenario)", () => {
    const { result, problems } = readC4(
      [
        "C4Container",
        '  Container(api, "API", "Go", "Serves orders")',
        '  Rel(api, db, "reads", "SQL")',
        '  ContainerDb(db, "Orders", "PostgreSQL")',
      ].join("\n"),
      at,
    );
    expect(problems).toEqual([]);
    const byKey = Object.fromEntries(result.components.map((c) => [c.key, c]));
    expect(byKey.api).toMatchObject({
      type: "container",
      name: "API",
      technology: "Go",
      description: "Serves orders",
    });
    expect(byKey.db).toMatchObject({ type: "container", technology: "PostgreSQL" });
    expect(byKey.db.description).toMatch(/^\[/);
    expect(result.connections).toEqual([
      { key: "rel-1", source: "api", target: "db", label: "reads", technology: "SQL" },
    ]);
    expect(result.flows).toBeUndefined();
  });

  it("nests elements in boundaries and keeps person, system and external variants", () => {
    const { result, problems } = readC4(
      [
        "C4Context",
        "  title Banking",
        '  Person(customer, "Customer", "A bank customer", $tags="v1")',
        '  Enterprise_Boundary(b0, "Bank") {',
        '    System(core, "Core Banking")',
        '    System_Boundary(b1, "Internal") {',
        '      SystemDb_Ext(mainframe, "Mainframe")',
        "    }",
        "  }",
        '  Rel_Back(core, customer, "notifies")',
        '  UpdateElementStyle(customer, $fontColor="red")',
      ].join("\n"),
      at,
    );
    expect(problems).toEqual([]);
    const byKey = Object.fromEntries(result.components.map((c) => [c.key, c]));
    expect(byKey.customer).toMatchObject({ type: "person", description: "A bank customer" });
    expect(byKey.b0).toMatchObject({ type: "panel", name: "Bank" });
    expect(byKey.core).toMatchObject({ type: "system", parentKey: "b0" });
    expect(byKey.b1).toMatchObject({ type: "panel", parentKey: "b0" });
    expect(byKey.mainframe).toMatchObject({ type: "system", parentKey: "b1" });
    // Rel_Back points the other way.
    expect(result.connections[0]).toMatchObject({ source: "customer", target: "core" });
  });

  it("turns a C4Dynamic diagram into a flow over its relationships, in order", () => {
    const { result } = readC4(
      [
        "C4Dynamic",
        "  title Sign in",
        '  Container(spa, "SPA")',
        '  Container(api, "API")',
        '  ContainerDb(db, "DB")',
        '  RelIndex(1, spa, api, "submits")',
        '  RelIndex(2, api, db, "checks")',
      ].join("\n"),
      at,
    );
    expect(result.flows).toEqual([
      {
        name: "Sign in",
        steps: [
          { key: "step-1", title: "submits", connectionKey: "rel-1", next: "step-2" },
          { key: "step-2", title: "checks", connectionKey: "rel-2" },
        ],
      },
    ]);
  });

  it("reports unread lines, unknown ends and an unclosed boundary", () => {
    const { problems } = readC4(
      [
        "C4Context",
        '  System(a, "A")',
        '  Boundary(b, "B") {',
        "  nonsense here",
        '  Rel(a, ghost, "x")',
      ].join("\n"),
      at,
    );
    expect(problems.map((p) => [p.code, p.line])).toEqual([
      ["MMD_C4_UNREAD_LINE", 4],
      ["MMD_C4_UNCLOSED_BOUNDARY", undefined],
      ["MMD_C4_UNKNOWN_END", 5],
    ]);
  });
});
