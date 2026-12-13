import type { LanguageContribution } from "../language.types";
import { MERMAID_GUIDE } from "./guide";
import { parseMermaid } from "./parse";
import { serializeMermaid } from "./serialize";
import { readMermaidHeader } from "./header";
import { validateMermaid } from "./validate";

export { meaningfulLines, readMermaidHeader, type MermaidHeader } from "./header";
export { MERMAID_PROBLEM_CODES, type MermaidProblemCode } from "./validate";

export const MERMAID_LANGUAGE_ID = "mermaid";

/** Whether a language id is the built-in Mermaid language. */
export function isMermaidLanguage(id: string | null | undefined): boolean {
  return id === MERMAID_LANGUAGE_ID;
}

/**
 * Mermaid as a built-in language (ADR-0015): it recognises, validates and documents; parses
 * flowcharts (API 1.24) and sequence diagrams with their flow (API 1.25); and serializes the
 * diagram's flows as the "mermaid" export format writes them. The Flows panel's import and the
 * guided paste keep their own, richer paths.
 */
export const mermaidLanguage: LanguageContribution = {
  id: MERMAID_LANGUAGE_ID,
  label: { key: "languages.mermaid.label" },
  extensions: ["mmd", "mermaid"],
  mime: "text/vnd.mermaid",
  detect: (text) => readMermaidHeader(text) !== null,
  validate: validateMermaid,
  parse: parseMermaid,
  serialize: serializeMermaid,
  guide: MERMAID_GUIDE,
};
