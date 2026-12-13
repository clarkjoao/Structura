import type { LanguageContribution } from "../language.types";
import { MERMAID_GUIDE } from "./guide";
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
 * Mermaid as a built-in language (ADR-0015). It recognises, validates and documents. It has no
 * `parse` and no `serialize` yet: the importer vocabulary has no flow-node shapes and diagram
 * snapshots carry no flows, so Mermaid's import and export keep their own paths (the Flows
 * panel, the guided paste, the "mermaid" export format).
 */
export const mermaidLanguage: LanguageContribution = {
  id: MERMAID_LANGUAGE_ID,
  label: { key: "languages.mermaid.label" },
  extensions: ["mmd", "mermaid"],
  mime: "text/vnd.mermaid",
  detect: (text) => readMermaidHeader(text) !== null,
  validate: validateMermaid,
  guide: MERMAID_GUIDE,
};
