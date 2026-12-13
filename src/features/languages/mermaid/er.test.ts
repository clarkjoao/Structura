import { describe, expect, it } from "vitest";
import "@/infrastructure/i18n";
import { readEr } from "./er";

const at = { anchor: { x: 0, y: 0 } };

describe("erDiagram (ADR-0015)", () => {
  it("reads entities with keys, and writes relationships into both descriptions (spec scenario)", () => {
    const { result, problems } = readEr(
      [
        "erDiagram",
        "  CUSTOMER ||--o{ ORDER : places",
        "  ORDER {",
        "    string id PK",
        '    string customerId FK "who ordered"',
        "    decimal? discount",
        "    string code UK",
        "  }",
      ].join("\n"),
      at,
    );
    expect(problems).toEqual([]);
    const byKey = Object.fromEntries(result.components.map((c) => [c.key, c]));
    expect(byKey.ORDER).toMatchObject({ type: "db-table" });
    expect(byKey.ORDER.columns).toEqual([
      { name: "id", dataType: "string", primaryKey: true },
      { name: "customerId", dataType: "string", foreignKey: true },
      { name: "discount", dataType: "decimal", nullable: true },
      { name: "code", dataType: "string", unique: true },
    ]);
    expect(byKey.CUSTOMER).toMatchObject({ type: "db-table", columns: [] });
    expect(byKey.CUSTOMER.description).toContain("places");
    expect(byKey.CUSTOMER.description).toContain("ORDER");
    expect(byKey.ORDER.description).toContain("CUSTOMER");
    expect(byKey.ORDER.description).toContain("0..N");
    expect(result.connections).toEqual([]);
    expect(result.warnings).toHaveLength(1);
  });

  it("reads word cardinalities, aliases and the * key marker", () => {
    const { result, problems } = readEr(
      [
        "erDiagram",
        "  p[Person] {",
        "    int *id",
        "  }",
        '  CAR 1 to zero or more "NAMED-DRIVER" : allows',
      ].join("\n"),
      at,
    );
    expect(problems).toEqual([]);
    const byKey = Object.fromEntries(result.components.map((c) => [c.key, c]));
    expect(byKey.p).toMatchObject({ name: "Person", columns: [{ name: "id", primaryKey: true }] });
    expect(byKey["NAMED-DRIVER"].description).toContain("CAR");
  });

  it("reports unread lines and attributes, and an unclosed entity", () => {
    const { problems } = readEr(
      ["erDiagram", "  ??? weird", "  T {", "    only-one-word", ""].join("\n"),
      at,
    );
    expect(problems.map((p) => [p.code, p.line])).toEqual([
      ["MMD_ER_UNREAD_LINE", 2],
      ["MMD_ER_UNREAD_ATTRIBUTE", 4],
      ["MMD_ER_UNCLOSED_ENTITY", 3],
    ]);
  });
});
