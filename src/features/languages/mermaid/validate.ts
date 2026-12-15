import {
  parseMermaidFlowchart,
  type FlowchartImportWarning,
} from "@/features/diagram/utils/import-mermaid-flowchart";
import { parseMermaidSequence } from "@/features/diagram/utils/import-mermaid-sequence";
import type { LanguageProblem } from "../language.types";
import {
  isBlockHeader,
  isC4Header,
  isStateHeader,
  meaningfulLines,
  readMermaidHeader,
} from "./header";
import { readArchitecture } from "./architecture";
import { readC4 } from "./c4";
import { readEr } from "./er";
import { readState } from "./state";
import { readClass } from "./class";
import { readBlock } from "./block";
import { mermaidProblem as problem, type MermaidProblemCode } from "./problems";

export { MERMAID_PROBLEM_CODES, type MermaidProblemCode } from "./problems";

/**
 * Mermaid's `validate` (ADR-0015): the errors the flowchart and sequence importers report today,
 * as coded, located problems. It does not re-parse Mermaid: it runs the same parsers the flow
 * import dialog runs and maps what they say, so the two never disagree.
 *
 * The codes are a public contract (agents rely on them). Add, never rename.
 */
const ORIGIN = { x: 0, y: 0 };
const ORIGIN_CTX = { anchor: ORIGIN };

/** The 1-based line of the first source line whose trimmed text is `content`. */
function lineOf(text: string, content: string): number | undefined {
  const index = text.split(/\r?\n/).findIndex((raw) => raw.trim() === content.trim());
  return index >= 0 ? index + 1 : undefined;
}

/** A parser error string → a coded problem. Unknown strings keep their text under MMD_PARSE_ERROR. */
function fromParserError(text: string, error: string): LanguageProblem {
  let match = /^Failed to parse line: (.*)$/s.exec(error);
  if (match) {
    return problem(
      "MMD_FLOWCHART_UNPARSED_LINE",
      "error",
      { text: match[1] },
      lineOf(text, match[1]),
    );
  }
  match = /^Unresolved nodes in edge (.*) -> (.*)$/.exec(error);
  if (match) {
    return problem("MMD_FLOWCHART_UNRESOLVED_EDGE", "error", {
      source: match[1],
      target: match[2],
    });
  }
  if (error === "Not a flowchart diagram") return problem("MMD_FLOWCHART_HEADER", "error", {}, 1);
  match = /^Unresolved participants in line: (.*)$/s.exec(error);
  if (match) {
    return problem(
      "MMD_SEQUENCE_UNRESOLVED_PARTICIPANTS",
      "error",
      { text: match[1] },
      lineOf(text, match[1]),
    );
  }
  match = /^Missing end for (.*) block$/.exec(error);
  if (match) return problem("MMD_SEQUENCE_MISSING_END", "error", { block: match[1] });
  if (error === "Text must contain a valid sequenceDiagram") {
    return problem("MMD_SEQUENCE_HEADER", "error", {}, 1);
  }
  return problem("MMD_PARSE_ERROR", "error", { text: error });
}

const WARNING_CODES: Record<FlowchartImportWarning["key"], MermaidProblemCode> = {
  subgraphDirectionIgnored: "MMD_FLOWCHART_SUBGRAPH_DIRECTION_IGNORED",
  subgraphEdgeInside: "MMD_FLOWCHART_SUBGRAPH_EDGE_INSIDE",
  subgraphUnclosed: "MMD_FLOWCHART_SUBGRAPH_UNCLOSED",
  subgraphStrayEnd: "MMD_FLOWCHART_SUBGRAPH_STRAY_END",
  edgeMerged: "MMD_FLOWCHART_EDGE_MERGED",
};

/**
 * `as` lets a caller that already decided the block's type (the flow import dialog reads the
 * header case-insensitively) skip recognition and get exactly that parser's findings.
 */
export function validateMermaid(
  text: string,
  as?: "flowchart" | "sequenceDiagram",
): LanguageProblem[] {
  const first = meaningfulLines(text)[0];
  if (!first) return [problem("MMD_EMPTY", "error")];
  const header = as ?? readMermaidHeader(text);
  if (!header) {
    return [problem("MMD_UNKNOWN_HEADER", "error", { text: first.text }, first.line)];
  }
  if (header === "journey" || header === "swimlane-beta") {
    return [problem("MMD_NOT_A_GRAPH", "info", { header }, first.line)];
  }
  if (header === "architecture-beta") return readArchitecture(text, ORIGIN_CTX).problems;
  if (header === "erDiagram") return readEr(text, ORIGIN_CTX).problems;
  if (isStateHeader(header)) return readState(text, ORIGIN_CTX).problems;
  if (header === "classDiagram") return readClass(text, ORIGIN_CTX).problems;
  if (isBlockHeader(header)) return readBlock(text, ORIGIN_CTX).problems;
  if (isC4Header(header)) return readC4(text, ORIGIN_CTX).problems;
  if (header === "sequenceDiagram") {
    return parseMermaidSequence(text, {}, {}, ORIGIN).errors.map((e) => fromParserError(text, e));
  }
  const plan = parseMermaidFlowchart(text, {}, {}, ORIGIN);
  return [
    ...plan.errors.map((e) => fromParserError(text, e)),
    // The flow import dialog's own warning texts, so the dialog reads the same as before.
    ...plan.warnings.map((w) => ({
      ...problem(WARNING_CODES[w.key], "warning", w.params),
      message: { key: `flows.importDialog.warnings.${w.key}`, values: w.params },
    })),
  ];
}
