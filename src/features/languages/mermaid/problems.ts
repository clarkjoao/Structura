import type { LanguageProblem } from "../language.types";

/**
 * Mermaid's problem codes (ADR-0015). A public contract: agents rely on them. Add, never rename.
 */
export const MERMAID_PROBLEM_CODES = [
  "MMD_EMPTY",
  "MMD_UNKNOWN_HEADER",
  "MMD_NOT_A_GRAPH",
  "MMD_FLOWCHART_HEADER",
  "MMD_FLOWCHART_UNPARSED_LINE",
  "MMD_FLOWCHART_UNRESOLVED_EDGE",
  "MMD_FLOWCHART_SUBGRAPH_DIRECTION_IGNORED",
  "MMD_FLOWCHART_SUBGRAPH_EDGE_INSIDE",
  "MMD_FLOWCHART_SUBGRAPH_UNCLOSED",
  "MMD_FLOWCHART_SUBGRAPH_STRAY_END",
  "MMD_FLOWCHART_EDGE_MERGED",
  "MMD_SEQUENCE_HEADER",
  "MMD_SEQUENCE_UNRESOLVED_PARTICIPANTS",
  "MMD_SEQUENCE_MISSING_END",
  "MMD_PARSE_ERROR",
  "MMD_ARCH_UNREAD_LINE",
  "MMD_ARCH_UNKNOWN_END",
  "MMD_ARCH_UNKNOWN_PARENT",
  "MMD_C4_UNREAD_LINE",
  "MMD_C4_UNKNOWN_END",
  "MMD_C4_UNCLOSED_BOUNDARY",
  "MMD_C4_CATALOG_SERVICE",
  "MMD_ER_UNREAD_LINE",
  "MMD_ER_UNCLOSED_ENTITY",
  "MMD_ER_UNREAD_ATTRIBUTE",
  "MMD_STATE_UNREAD_LINE",
  "MMD_STATE_UNCLOSED",
  "MMD_STATE_STRAY_END",
  "MMD_STATE_NOTE_IGNORED",
  "MMD_STATE_CONCURRENCY_IGNORED",
  "MMD_CLASS_UNREAD_LINE",
  "MMD_CLASS_UNCLOSED",
  "MMD_CLASS_NOTE_IGNORED",
  "MMD_BLOCK_UNREAD_LINE",
  "MMD_BLOCK_UNCLOSED",
  "MMD_BLOCK_STRAY_END",
  "MMD_BLOCK_UNKNOWN_END",
] as const;

export type MermaidProblemCode = (typeof MERMAID_PROBLEM_CODES)[number];

export function mermaidProblem(
  code: MermaidProblemCode,
  severity: LanguageProblem["severity"],
  values: Record<string, string | number> = {},
  line?: number,
): LanguageProblem {
  return {
    code,
    severity,
    ...(line !== undefined ? { line } : {}),
    message: { key: `languages.mermaid.problems.${code}`, values },
    hint: { key: `languages.mermaid.hints.${code}`, values },
  };
}
