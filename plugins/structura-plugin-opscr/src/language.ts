import { compileSources, type Diagnostic } from "opscr/core";
import { OPSCR_SKILL } from "./generated/opscr-skill";
import { opscrExporter } from "./export-opscr";
import { importOpscr } from "./import-opscr";
import type {
  LanguageContribution,
  LanguageProblem,
  LanguageProblemSeverity,
} from "./types/plugin.types";

/**
 * opscr as a text language (plugin API 1.23, ADR-0015): the importer and the exporter this
 * plugin had, plus what an agent needs to loop on its own output — recognition, opscr's
 * diagnostics as coded problems, and the opscr-architect skill as the guide.
 */

const OPSCR_API_VERSION = /^\s*apiVersion:\s*["']?opscr\.dev\//m;

/** `eda/orphan-topic` → `OPSCR_EDA_ORPHAN_TOPIC`; no rule id → `OPSCR_DIAGNOSTIC`. */
export function problemCode(ruleId: string | undefined): string {
  const slug = (ruleId ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return slug ? `OPSCR_${slug}` : "OPSCR_DIAGNOSTIC";
}

function severityOf(d: Diagnostic): LanguageProblemSeverity {
  return d.severity === "error" ? "error" : d.severity === "warning" ? "warning" : "info";
}

export function toProblem(d: Diagnostic): LanguageProblem {
  const message = d.fieldPath ? `${d.fieldPath}: ${d.message}` : d.message;
  return {
    code: problemCode(d.ruleId),
    severity: severityOf(d),
    ...(d.line !== undefined ? { line: d.line } : {}),
    message: { text: message },
    ...(d.suggestion ? { hint: { text: d.suggestion } } : {}),
  };
}

export const opscrLanguage: LanguageContribution = {
  id: "opscr",
  label: { text: { en: "opscr manifests", "pt-BR": "Manifestos opscr" } },
  extensions: ["opscr.yaml", "yaml", "yml"],
  mime: "application/yaml",
  detect: (text) => OPSCR_API_VERSION.test(text),
  validate: async (text) => {
    const { result } = await compileSources({
      files: [{ path: "input.opscr.yaml", content: text }],
    });
    return result.diagnostics.map(toProblem);
  },
  parse: importOpscr,
  serialize: opscrExporter.export,
  guide: OPSCR_SKILL["SKILL.md"] ?? "# opscr",
};
