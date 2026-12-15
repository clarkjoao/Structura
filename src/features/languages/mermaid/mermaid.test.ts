import { describe, expect, it } from "vitest";
import i18n from "@/infrastructure/i18n";
import { parseMermaidFlowchart } from "@/features/diagram/utils/import-mermaid-flowchart";
import { isMermaid } from "@/features/diagram-kinds/guided/guided.mermaid.parse";
import { readMermaidHeader } from "./header";
import { MERMAID_PROBLEM_CODES, validateMermaid } from "./validate";
import { mermaidLanguage } from "./index";

const codes = (text: string) => validateMermaid(text).map((p) => [p.code, p.severity, p.line]);

describe("readMermaidHeader", () => {
  it("reads the header past fences, front matter and comments", () => {
    expect(readMermaidHeader("```mermaid\nflowchart TD\n  a --> b\n```")).toBe("flowchart");
    expect(readMermaidHeader("---\ntitle: x\n---\n%% hi\ngraph LR\n a-->b")).toBe("graph");
    expect(readMermaidHeader("sequenceDiagram\n A->>B: hi")).toBe("sequenceDiagram");
    expect(readMermaidHeader('pie\n  "a": 1')).toBeNull();
    expect(readMermaidHeader("Cliente: Escolhe produto")).toBeNull();
  });

  it("the language recognises sequence diagrams, the guided kind does not", () => {
    expect(mermaidLanguage.detect("sequenceDiagram\n A->>B: hi")).toBe(true);
    expect(isMermaid("sequenceDiagram\n A->>B: hi")).toBe(false);
  });
});

describe("validateMermaid", () => {
  it("reports an empty text and an unknown header with its line", () => {
    expect(codes("  \n%% only a comment\n")).toEqual([["MMD_EMPTY", "error", undefined]]);
    expect(codes('\npie\n  "a": 1')).toEqual([["MMD_UNKNOWN_HEADER", "error", 2]]);
  });

  it("says journeys and swimlanes are kind content, not an error", () => {
    expect(codes("journey\n  title x")).toEqual([["MMD_NOT_A_GRAPH", "info", 1]]);
  });

  it("maps every flowchart parser error to a code, with the line when the parser names one", () => {
    const text = "flowchart LR\n  A --> B\n  ??? not a line";
    expect(codes(text)).toContainEqual(["MMD_FLOWCHART_UNPARSED_LINE", "error", 3]);
    const plan = parseMermaidFlowchart(text, {}, {}, { x: 0, y: 0 });
    expect(validateMermaid(text).filter((p) => p.severity === "error")).toHaveLength(
      plan.errors.length,
    );
  });

  it("reports a flowchart header without a direction", () => {
    expect(codes("graph\n  A --> B")).toEqual([["MMD_FLOWCHART_HEADER", "error", 1]]);
  });

  it("maps the flowchart warnings to the flow dialog's own texts", () => {
    const [warning] = validateMermaid("flowchart LR\n  subgraph s [S]\n  A --> B");
    expect(warning).toMatchObject({
      code: "MMD_FLOWCHART_SUBGRAPH_UNCLOSED",
      severity: "warning",
      message: { key: "flows.importDialog.warnings.subgraphUnclosed" },
    });
  });

  it("maps sequence errors", () => {
    expect(codes("sequenceDiagram\n  loop every minute\n  A->>B: hi")).toContainEqual([
      "MMD_SEQUENCE_MISSING_END",
      "error",
      undefined,
    ]);
  });

  it("valid text has no error", () => {
    expect(validateMermaid("flowchart LR\n  A[API] --> B[(DB)]")).toEqual([]);
    expect(validateMermaid("sequenceDiagram\n  A->>B: hi")).toEqual([]);
  });

  it.each(["en", "pt-BR"])("every code has a message and a hint in %s", (locale) => {
    for (const code of MERMAID_PROBLEM_CODES) {
      expect(i18n.exists(`languages.mermaid.problems.${code}`, { lng: locale })).toBe(true);
      expect(i18n.exists(`languages.mermaid.hints.${code}`, { lng: locale })).toBe(true);
    }
    for (const code of ["LANG_UNKNOWN", "LANG_VALIDATE_FAILED"]) {
      expect(i18n.exists(`languages.problems.${code}`, { lng: locale })).toBe(true);
    }
  });
});
