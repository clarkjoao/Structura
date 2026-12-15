import { describe, expect, it } from "vitest";
import type { PluginComponentInput } from "@/features/plugins/plugin.types";
import "@/infrastructure/i18n";
import { readMermaidHeader } from "./header";
import { readClass } from "./class";

const at = { anchor: { x: 0, y: 0 } };
const read = (lines: string[]) => readClass(lines.join("\n"), at);
const byKey = (components: PluginComponentInput[]) =>
  Object.fromEntries(components.map((c) => [c.key, c]));

describe("classDiagram (ADR-0015)", () => {
  it("is recognised, with -v2 read as the same diagram", () => {
    expect(readMermaidHeader("classDiagram")).toBe("classDiagram");
    expect(readMermaidHeader("classDiagram-v2\n  class A")).toBe("classDiagram");
  });

  it("reads classes with their members, a stereotype and a label", () => {
    const { result, problems } = read([
      "classDiagram",
      "  class Animal {",
      "    <<abstract>>",
      "    +String name",
      "    +eat() void",
      "  }",
      "  Animal : +int age",
      '  class Duck["Mallard duck"]',
      "  class Shape~T~",
    ]);
    expect(problems).toEqual([]);
    const parts = byKey(result.components);
    expect(parts.Animal).toMatchObject({
      type: "container",
      technology: "abstract",
      description: "+String name\n+eat() void\n+int age",
    });
    expect(parts.Duck.name).toBe("Mallard duck");
    expect(parts.Shape.name).toBe("Shape<T>");
  });

  it("points each relationship from the class that holds, extends or depends to the other", () => {
    const { result, problems } = read([
      "classDiagram",
      "  Animal <|-- Duck",
      "  Duck ..|> Swimmer",
      "  Zoo *-- Animal",
      "  Pond --o Duck",
      '  Zoo "1" --> "many" Keeper : employs',
      "  Keeper ..> Log",
      "  Zoo -- Visitor",
    ]);
    expect(problems).toEqual([]);
    expect(result.connections).toEqual([
      { source: "Duck", target: "Animal", label: "extends" },
      { source: "Duck", target: "Swimmer", label: "implements" },
      { source: "Zoo", target: "Animal", label: "composes" },
      { source: "Duck", target: "Pond", label: "aggregates" },
      { source: "Zoo", target: "Keeper", label: "employs · 1 … many" },
      { source: "Keeper", target: "Log", label: "depends on" },
      { source: "Zoo", target: "Visitor" },
    ]);
    // Classes named only by a relationship are declared.
    expect(byKey(result.components)).toHaveProperty("Visitor");
  });

  it("joins two relations between the same pair into one connection", () => {
    const { result } = read([
      "classDiagram",
      "  Zoo *-- Animal",
      "  Zoo --> Animal : houses",
      "  Zoo --> Animal : houses",
    ]);
    expect(result.connections).toEqual([
      { source: "Zoo", target: "Animal", label: "composes / houses" },
    ]);
  });

  it("nests classes in a namespace panel", () => {
    const { result, problems } = read([
      "classDiagram",
      "  namespace Billing {",
      "    class Invoice",
      "    class Payment {",
      "      +pay()",
      "    }",
      "  }",
    ]);
    expect(problems).toEqual([]);
    const parts = byKey(result.components);
    expect(parts.Billing.type).toBe("panel");
    expect(parts.Invoice.parentKey).toBe("Billing");
    expect(parts.Payment.parentKey).toBe("Billing");
  });

  it("warns about notes, and reports what it cannot read or close", () => {
    const { result, problems } = read([
      "classDiagram",
      "  direction RL",
      '  note for Animal "a note"',
      "  class A {",
      "  ???",
    ]);
    expect(problems.map((p) => p.code)).toEqual(["MMD_CLASS_NOTE_IGNORED", "MMD_CLASS_UNCLOSED"]);
    expect(result.warnings).toHaveLength(1);
    expect(read(["classDiagram", "  what is this"]).problems[0]).toMatchObject({
      code: "MMD_CLASS_UNREAD_LINE",
      line: 2,
    });
  });
});
