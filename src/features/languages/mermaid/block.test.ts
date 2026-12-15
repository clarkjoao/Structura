import { describe, expect, it } from "vitest";
import "@/infrastructure/i18n";
import { readMermaidHeader } from "./header";
import { readBlock } from "./block";

const at = { anchor: { x: 0, y: 0 } };
const read = (lines: string[]) => readBlock(lines.join("\n"), at);
type Part = {
  key: string;
  name: string;
  type: string;
  flowShape?: string;
  x: number;
  y: number;
  width?: number;
  parentKey?: string;
};
const parts = (components: object[]) =>
  Object.fromEntries((components as Part[]).map((c) => [c.key, c]));

describe("block-beta (ADR-0015)", () => {
  it("is recognised, and does not take a word that merely starts with block", () => {
    expect(readMermaidHeader("block-beta\n  a")).toBe("block-beta");
    expect(readMermaidHeader("block\n  a")).toBe("block");
    expect(readMermaidHeader("blockquote")).toBeNull();
  });

  it("reads columns, spans and space without making blocks of them", () => {
    const { result, problems } = read([
      "block-beta",
      "  columns 3",
      "  a b c",
      "  d:2 e",
      "  space f:2",
    ]);
    expect(problems).toEqual([]);
    // Structura arranges the diagram; the grid is read and dropped.
    expect(Object.keys(parts(result.components)).sort()).toEqual(["a", "b", "c", "d", "e", "f"]);
  });

  it("reads shapes and labels", () => {
    const { result, problems } = read([
      "block-beta",
      '  a["Rectangle"] b("Round") c(("Circle")) d{"Decision"} e{{"Hex"}} f[("DB")] g(["Pill"])',
    ]);
    expect(problems).toEqual([]);
    const p = parts(result.components);
    expect(p.a).toMatchObject({ name: "Rectangle", flowShape: "rectangle" });
    expect(p.b).toMatchObject({ name: "Round", flowShape: "rounded" });
    expect(p.c).toMatchObject({ name: "Circle", flowShape: "stadium" });
    expect(p.d).toMatchObject({ name: "Decision", flowShape: "diamond" });
    expect(p.e).toMatchObject({ name: "Hex", flowShape: "hexagon" });
    expect(p.f).toMatchObject({ name: "DB", flowShape: "cylinder" });
    expect(p.g).toMatchObject({ name: "Pill", flowShape: "stadium" });
  });

  it("nests block:id as a panel with its own columns", () => {
    const { result, problems } = read([
      "block-beta",
      "  columns 2",
      "  x",
      "  block:group:1",
      "    columns 1",
      "    p",
      "    q",
      "  end",
    ]);
    expect(problems).toEqual([]);
    const p = parts(result.components);
    expect(p.group.type).toBe("panel");
    expect(p.p.parentKey).toBe("group");
    expect(p.q.parentKey).toBe("group");
    expect(p.x.parentKey).toBeUndefined();
  });

  it("reads edges with and without a label, and reports an undeclared end", () => {
    const { result, problems } = read([
      "block-beta",
      "  a b c",
      "  a --> b",
      '  b -- "calls" --> c',
      "  c --> nowhere",
    ]);
    expect(result.connections).toEqual([
      { source: "a", target: "b" },
      { source: "b", target: "c", label: "calls" },
    ]);
    expect(problems).toEqual([expect.objectContaining({ code: "MMD_BLOCK_UNKNOWN_END", line: 5 })]);
  });

  it("reports an unclosed block, a stray end and a line it cannot read", () => {
    expect(read(["block-beta", "  block:g", "    a"]).problems[0]).toMatchObject({
      code: "MMD_BLOCK_UNCLOSED",
      line: 2,
    });
    expect(read(["block-beta", "  end"]).problems[0].code).toBe("MMD_BLOCK_STRAY_END");
    expect(read(["block-beta", '  a["unterminated']).problems[0].code).toBe(
      "MMD_BLOCK_UNREAD_LINE",
    );
  });
});
