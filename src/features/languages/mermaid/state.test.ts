import { describe, expect, it } from "vitest";
import type { PluginComponentInput } from "@/features/plugins/plugin.types";
import "@/infrastructure/i18n";
import { readMermaidHeader } from "./header";
import { readState } from "./state";

const at = { anchor: { x: 0, y: 0 } };
const read = (lines: string[]) => readState(lines.join("\n"), at);
const byKey = (components: PluginComponentInput[]) =>
  Object.fromEntries(components.map((c) => [c.key, c]));

describe("stateDiagram (ADR-0015)", () => {
  it("is recognised in both spellings", () => {
    expect(readMermaidHeader("stateDiagram")).toBe("stateDiagram");
    expect(readMermaidHeader("stateDiagram-v2\n  [*] --> A")).toBe("stateDiagram-v2");
  });

  it("reads states, [*] as a start and an end, and labelled transitions", () => {
    const { result, problems } = read([
      "stateDiagram-v2",
      "  [*] --> Still",
      "  Still --> Moving : push",
      "  Moving --> Still",
      "  Moving --> [*]",
    ]);
    expect(problems).toEqual([]);
    const parts = byKey(result.components);
    expect(parts.Still).toMatchObject({ type: "process-node", flowShape: "rounded" });
    expect(parts.__start__).toMatchObject({ flowShape: "start" });
    expect(parts.__end__).toMatchObject({ flowShape: "end" });
    expect(result.connections).toEqual([
      { source: "__start__", target: "Still" },
      { source: "Still", target: "Moving", label: "push" },
      { source: "Moving", target: "Still" },
      { source: "Moving", target: "__end__" },
    ]);
  });

  it("reads aliases, descriptions, and choice / fork / join stereotypes", () => {
    const { result, problems } = read([
      "stateDiagram-v2",
      '  state "Waiting for payment" as wait',
      "  wait : a card is needed",
      "  wait : or a transfer",
      "  state check <<choice>>",
      "  state split <<fork>>",
      "  state merge <<join>>",
      "  wait --> check",
    ]);
    expect(problems).toEqual([]);
    const parts = byKey(result.components);
    expect(parts.wait).toMatchObject({
      name: "Waiting for payment",
      description: "a card is needed\nor a transfer",
    });
    expect(parts.check).toMatchObject({ flowShape: "diamond" });
    expect(parts.split).toMatchObject({ flowShape: "junction-and" });
    expect(parts.merge).toMatchObject({ flowShape: "junction-and" });
  });

  it("nests composite states as panels, each with its own start and end", () => {
    const { result, problems } = read([
      "stateDiagram-v2",
      "  [*] --> Active",
      "  state Active {",
      "    [*] --> Idle",
      "    Idle --> Working",
      "    Working --> [*]",
      "  }",
      "  Active --> [*]",
    ]);
    expect(problems).toEqual([]);
    const parts = byKey(result.components);
    expect(parts.Active.type).toBe("panel");
    expect(parts.Idle.parentKey).toBe("Active");
    expect(parts["__start__Active"].parentKey).toBe("Active");
    expect(parts["__end__Active"].parentKey).toBe("Active");
    expect(parts.__start__.parentKey).toBeUndefined();
  });

  it("ignores notes and concurrency with a warning, and reports what it cannot read", () => {
    const { result, problems } = read([
      "stateDiagram-v2",
      "  direction LR",
      "  state A {",
      "    X --> Y",
      "    --",
      "    P --> Q",
      "  }",
      "  note right of A",
      "    long note",
      "  end note",
      "  this is not a line",
    ]);
    expect(problems.map((p) => p.code)).toEqual([
      "MMD_STATE_CONCURRENCY_IGNORED",
      "MMD_STATE_NOTE_IGNORED",
      "MMD_STATE_UNREAD_LINE",
    ]);
    expect(problems[2].line).toBe(11);
    expect(result.warnings).toHaveLength(2);
  });

  it("reports an unclosed composite and a stray }", () => {
    expect(read(["stateDiagram-v2", "  state A {", "    X --> Y"]).problems[0]).toMatchObject({
      code: "MMD_STATE_UNCLOSED",
      line: 2,
    });
    expect(read(["stateDiagram-v2", "  }"]).problems[0].code).toBe("MMD_STATE_STRAY_END");
  });
});
