import type { LanguageText } from "@/features/plugins/plugin.types";

export type {
  LanguageContribution,
  LanguageProblem,
  LanguageProblemSeverity,
  LanguageText,
} from "@/features/plugins/plugin.types";

/**
 * Text languages (ADR-0015).
 *
 * The host knows no architecture text language. A language — built-in (Mermaid) or a plugin's
 * (opscr, CALM) — is a contribution through this one contract, and every surface that offers,
 * recognises, validates or imports text asks the registry instead of naming a language.
 *
 * The contract itself lives in the plugin API types (`plugin.types.ts`), which the plugins
 * receive verbatim; this module re-exports it for the host.
 */

/** What a consumer (the menus, later the skill and the MCP) sees of a language. */
export interface LanguageSummary {
  id: string;
  label: LanguageText;
  extensions: string[];
  builtIn: boolean;
  canParse: boolean;
  canSerialize: boolean;
}
