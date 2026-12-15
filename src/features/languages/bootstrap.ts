import { getLanguage, registerLanguage } from "./registry";
import { mermaidLanguage } from "./mermaid/index";

/**
 * Registers the built-in languages. Idempotent: the app shell, the embed and tests may all
 * call it.
 */
export function registerBuiltInLanguages(): void {
  if (!getLanguage(mermaidLanguage.id)) registerLanguage(mermaidLanguage);
}
