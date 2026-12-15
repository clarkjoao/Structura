import { runPluginImport, type PluginImportOutcome } from "@/features/plugins/run-plugin-import";
import { summarize } from "./detect";
import type { LanguageProblem, LanguageSummary } from "./language.types";
import { allLanguages, getLanguage } from "./registry";

export { detectLanguage } from "./detect";

/**
 * The language service (ADR-0015): the one entry that surfaces offering text languages — the
 * menus today, the skill, the MCP server and the embed later — call. It names no language.
 * Every function reads the registry when called, never at module load.
 */

export function listLanguages(): LanguageSummary[] {
  return allLanguages().map(summarize);
}

function unknownLanguage(id: string): LanguageProblem[] {
  return [
    {
      code: "LANG_UNKNOWN",
      severity: "error",
      message: { key: "languages.problems.LANG_UNKNOWN", values: { id } },
    },
  ];
}

/** Coded, located problems. Never throws: a throwing language becomes one problem. */
export async function validateText(id: string, text: string): Promise<LanguageProblem[]> {
  const language = getLanguage(id);
  if (!language) return unknownLanguage(id);
  try {
    return await language.validate(text);
  } catch (error) {
    return [
      {
        code: "LANG_VALIDATE_FAILED",
        severity: "error",
        message: {
          key: "languages.problems.LANG_VALIDATE_FAILED",
          values: { id, error: error instanceof Error ? error.message : String(error) },
        },
      },
    ];
  }
}

export async function readGuide(id: string): Promise<string | null> {
  const language = getLanguage(id);
  if (!language) return null;
  return typeof language.guide === "function" ? language.guide() : language.guide;
}

export type LanguageImportOutcome =
  | PluginImportOutcome
  | { ok: false; reason: "invalid"; problems: LanguageProblem[] }
  | { ok: false; reason: "cannot-parse" };

/**
 * Validate, then import into the active diagram through the plugin import path: the host
 * mints ids and places the result, and the whole import is one undo step. Any `error` problem
 * stops it before anything changes.
 */
export async function importText(id: string, text: string): Promise<LanguageImportOutcome> {
  const language = getLanguage(id);
  if (!language) return { ok: false, reason: "invalid", problems: unknownLanguage(id) };
  const parse = language.parse;
  if (!parse) return { ok: false, reason: "cannot-parse" };
  const problems = await validateText(id, text);
  if (problems.some((problem) => problem.severity === "error")) {
    return { ok: false, reason: "invalid", problems };
  }
  return runPluginImport(
    {
      id: `language:${id}`,
      label: "",
      extensions: language.extensions,
      import: (contents, ctx) => parse.call(language, contents, ctx),
    },
    text,
  );
}
