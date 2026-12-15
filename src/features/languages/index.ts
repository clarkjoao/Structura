export type {
  LanguageContribution,
  LanguageProblem,
  LanguageProblemSeverity,
  LanguageSummary,
  LanguageText,
} from "./language.types";
export {
  allLanguages,
  getLanguage,
  isBuiltInLanguage,
  isBuiltInLanguageId,
  isContributedLanguageId,
  registerLanguage,
  subscribeLanguages,
  unregisterLanguage,
} from "./registry";
export {
  detectLanguage,
  importText,
  listLanguages,
  readGuide,
  validateText,
  type LanguageImportOutcome,
} from "./service";
export { registerBuiltInLanguages } from "./bootstrap";
export { MERMAID_LANGUAGE_ID, isMermaidLanguage } from "./mermaid";
