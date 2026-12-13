import type { LanguageContribution } from "../language.types";
import { MERMAID_GUIDE } from "./guide";
import { parseMermaid } from "./parse";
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
 * Mermaid as a built-in language (ADR-0015). It recognises, validates, documents, and parses
 * flowcharts (plugin API 1.24 carries their shapes). It has no `serialize` yet: diagram snapshots
 * carry no flows, so the Mermaid export keeps its own path (the "mermaid" export format), as do
 * the Flows panel's import and the guided paste.
 */
export const mermaidLanguage: LanguageContribution = {
  id: MERMAID_LANGUAGE_ID,
  label: { key: "languages.mermaid.label" },
  extensions: ["mmd", "mermaid"],
  mime: "text/vnd.mermaid",
  detect: (text) => readMermaidHeader(text) !== null,
  validate: validateMermaid,
  parse: parseMermaid,
  guide: MERMAID_GUIDE,
};
