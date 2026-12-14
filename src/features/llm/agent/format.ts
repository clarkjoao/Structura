import type { BridgeProblem, BridgeRenderResult } from "@/features/host-api/protocol";

/**
 * What the model reads of a host API result. The same words the MCP server's tools use
 * (`mcp/src/tools.ts`), so the `structura-architect` skill, written once, means the same thing in
 * the chat and in an external agent. Both suites pin the same sample.
 */

export function formatProblems(problems: readonly BridgeProblem[]): string {
  if (problems.length === 0) return "No problems.";
  return problems
    .map((p) => {
      const where = p.line ? `line ${p.line}${p.column ? `:${p.column}` : ""} ` : "";
      const hint = p.hint ? `\n    fix: ${p.hint}` : "";
      return `- ${p.severity.toUpperCase()} ${p.code} ${where}— ${p.message}${hint}`;
    })
    .join("\n");
}

export function formatRender(result: BridgeRenderResult): string {
  const errors = result.problems.filter((p) => p.severity === "error");
  const lines = [
    errors.length > 0
      ? `Nothing was drawn in "${result.diagramName}" (${result.diagramId}): the text has errors.`
      : `Drew into "${result.diagramName}" (${result.diagramId}): ${result.added.elements} elements, ${result.added.connections} connections, ${result.added.flows} flows. It is open in the user's tab, laid out, as one undo step.`,
  ];
  if (result.proposal) {
    lines.push(
      "",
      "It is a PROPOSAL: the elements are marked in the user's tab with Keep and Discard, and the user decides. Tell them it awaits their review; do not draw it again if they have not answered.",
    );
  }
  if (result.problems.length > 0) lines.push("", "Problems:", formatProblems(result.problems));
  if (result.warnings.length > 0)
    lines.push("", "Warnings:", ...result.warnings.map((w) => `- ${w}`));
  if (errors.length === 0) {
    lines.push("", "Check it with structura_screenshot before telling the user it is done.");
  }
  return lines.join("\n");
}
