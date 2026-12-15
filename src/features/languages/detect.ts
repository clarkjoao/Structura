import type { LanguageContribution, LanguageSummary } from "./language.types";
import { allLanguages } from "./registry";

/**
 * Recognition, kept in a leaf next to the registry (no store, no plugin runtime) so diagram
 * kinds can ask it without closing an import cycle through the store.
 */

export function summarize(entry: {
  contribution: LanguageContribution;
  builtIn: boolean;
}): LanguageSummary {
  const { contribution, builtIn } = entry;
  return {
    id: contribution.id,
    label: contribution.label,
    extensions: [...contribution.extensions],
    builtIn,
    canParse: typeof contribution.parse === "function",
    canSerialize: typeof contribution.serialize === "function",
  };
}

/** The first language that recognises the text: built-ins first, then plugins in order. */
export function detectLanguage(text: string): LanguageSummary | null {
  for (const entry of allLanguages()) {
    try {
      if (entry.contribution.detect(text)) return summarize(entry);
    } catch (error) {
      console.error(`[languages] detect of "${entry.contribution.id}" threw:`, error);
    }
  }
  return null;
}
